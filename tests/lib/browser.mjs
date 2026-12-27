// Headless Edge/Chrome driver over the DevTools protocol. No dependencies:
// Node 22+ ships fetch and WebSocket.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PROFILES = join(ROOT, 'tests', '.profiles');

const BROWSERS = [
  process.env.EASYTOOL_BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.env.EASYTOOL_PROFILE) {
  console.warn('Warning: EASYTOOL_PROFILE is set. Other programs on this computer can control the test\n' +
    'browser while it runs. Use a separate test account, never your own profile.\n');
}

let nextPort = 9400 + Math.floor(Math.random() * 400);

class Connection {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
    this.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else if (msg.method) {
        this.listeners.forEach((fn) => fn(msg));
      }
    };
  }
  open() {
    return new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

export class Page {
  constructor(browser, conn) {
    this.browser = browser;
    this.conn = conn;
    this.contexts = new Map(); // contextId -> { origin, type }
    // Uncaught errors and console.error calls coming from the extension.
    this.extensionErrors = [];
    conn.listeners.add((m) => {
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        const where = (d.url || '') + ' ' + JSON.stringify(d.stackTrace || '');
        if (where.includes('chrome-extension://')) {
          this.extensionErrors.push((d.exception && d.exception.description) || d.text);
        }
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        const text = m.params.args.map((a) => a.value || a.description || '').join(' ');
        if (text.includes('[EasyTool]')) this.extensionErrors.push(text);
      }
      if (m.method === 'Runtime.executionContextCreated') {
        const c = m.params.context;
        this.contexts.set(c.id, { origin: c.origin, type: c.auxData && c.auxData.type, frame: c.auxData && c.auxData.frameId });
      } else if (m.method === 'Runtime.executionContextsCleared') {
        this.contexts.clear();
      }
    });
  }

  async init() {
    await this.conn.send('Page.enable');
    await this.conn.send('Runtime.enable');
  }

  async goto(url, { settle = 2500 } = {}) {
    await this.conn.send('Page.navigate', { url });
    await this.waitFor(() => document.readyState === 'complete', { timeout: 30000 });
    await sleep(settle);
  }

  async reload({ settle = 2500 } = {}) {
    await this.conn.send('Page.reload', { ignoreCache: false });
    await sleep(500);
    await this.waitFor(() => document.readyState === 'complete', { timeout: 30000 });
    await sleep(settle);
  }

  // Evaluate a function (or expression string) in the page's main world.
  // `contextId` targets another world, e.g. the extension's isolated world.
  async eval(fn, ...args) {
    return this._eval(undefined, fn, args);
  }

  async evalIsolated(fn, ...args) {
    const ctx = [...this.contexts.entries()].find(([, c]) =>
      c.type === 'isolated' && c.origin && c.origin.startsWith('chrome-extension://'));
    if (!ctx) throw new Error('Extension isolated world not found on this page');
    return this._eval(ctx[0], fn, args);
  }

  async _eval(contextId, fn, args) {
    const expression = typeof fn === 'function'
      ? `(${fn.toString()})(...${JSON.stringify(args)})`
      : fn;
    const r = await this.conn.send('Runtime.evaluate', {
      expression, contextId, returnByValue: true, awaitPromise: true, userGesture: true,
    });
    if (r.exceptionDetails) {
      throw new Error('Page error: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    }
    return r.result.value;
  }

  // Poll a page function until it returns something truthy.
  async waitFor(fn, { timeout = 15000, interval = 250, args = [], message } = {}) {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) {
      try {
        last = await this.eval(fn, ...args);
        if (last) return last;
      } catch (e) { last = e.message; }
      await sleep(interval);
    }
    throw new Error((message || 'waitFor timed out') + (last !== undefined ? ` (last: ${JSON.stringify(last)})` : ''));
  }

  async click(selector) {
    const box = await this.eval((sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, selector);
    if (!box) throw new Error('click: no element for ' + selector);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await this.conn.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
    }
  }

  async screenshot(path, clip) {
    const { writeFileSync } = await import('node:fs');
    // Background tabs do not repaint: bring this one forward and let it paint.
    await this.conn.send('Page.bringToFront');
    await sleep(300);
    // clip is in viewport coordinates (getBoundingClientRect); CDP wants document ones.
    let c = null;
    if (clip) {
      const scroll = await this.eval(() => ({ x: window.scrollX, y: window.scrollY }));
      c = { x: clip.x + scroll.x, y: clip.y + scroll.y, width: clip.width, height: clip.height, scale: 1 };
    }
    const r = await this.conn.send('Page.captureScreenshot', { format: 'png', ...(c ? { clip: c } : {}) });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
  }

  async setViewport(width, height, deviceScaleFactor = 1) {
    await this.conn.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
  }

  close() {
    return this.browser._closeTarget(this);
  }
}

export class Browser {
  static async launch({ extension = true, lang = 'pt-PT', profile = 'default', fresh = true, width = 1600, height = 1000 } = {}) {
    const exe = BROWSERS.find((p) => existsSync(p));
    if (!exe) throw new Error('No Edge/Chrome found. Set EASYTOOL_BROWSER to its path.');
    const port = nextPort++;
    const userDir = process.env.EASYTOOL_PROFILE || join(PROFILES, profile);
    const own = !process.env.EASYTOOL_PROFILE;
    if (fresh && own) rmSync(userDir, { recursive: true, force: true });
    mkdirSync(join(userDir, 'Default'), { recursive: true });
    if (own) {
      // Edge silently signs fresh profiles into the Windows Microsoft account
      // and syncs everything (history, passwords, extension storage) both
      // ways. Test profiles must never do that: forbid sign-in up front.
      writeFileSync(join(userDir, 'Default', 'Preferences'), JSON.stringify({
        signin: { allowed: false, allowed_on_next_startup: false },
        sync: { requested: false },
        browser: { has_seen_welcome_page: true },
      }));
    }

    const args = [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDir}`,
      `--lang=${lang}`,
      `--accept-lang=${lang}`,
      `--window-size=${width},${height}`,
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-features=msImplicitSignin,msEdgeSyncConsent,EdgeSync,msSyncOnboarding,msEdgeOnRampFRE',
    ];
    if (extension) {
      args.push(`--load-extension=${ROOT}`, `--disable-extensions-except=${ROOT}`);
    }
    args.push('about:blank');

    const proc = spawn(exe, args, { stdio: 'ignore' });
    const b = new Browser(proc, port);
    b.userDir = own ? userDir : null;
    await b._waitReady();
    return b;
  }

  constructor(proc, port) {
    this.proc = proc;
    this.port = port;
    this.pages = [];
    this.extensionId = null;
  }

  async _waitReady() {
    let exited = null;
    this.proc.once('exit', (code) => { exited = code; });
    for (let i = 0; i < 120; i++) {
      if (exited !== null) throw new Error(`Browser exited during startup (code ${exited})`);
      try {
        const v = await (await fetch(`http://127.0.0.1:${this.port}/json/version`)).json();
        this.browserWs = v.webSocketDebuggerUrl;
        return;
      } catch (_) { await sleep(250); }
    }
    throw new Error('Browser did not start');
  }

  async newPage(url = 'about:blank') {
    const t = await (await fetch(`http://127.0.0.1:${this.port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
    const conn = new Connection(t.webSocketDebuggerUrl);
    await conn.open();
    const page = new Page(this, conn);
    page.targetId = t.id;
    await page.init();
    if (!this._consentSet) {
      // EU visitors get a cookie-consent wall on some pages. SOCS=CAI is the
      // "reject all" answer, which skips the wall without consenting to tracking.
      await conn.send('Network.setCookie', {
        name: 'SOCS', value: 'CAI', domain: '.youtube.com', path: '/', secure: true,
      });
      this._consentSet = true;
    }
    this.pages.push(page);
    return page;
  }

  async _closeTarget(page) {
    page.conn.close();
    this.pages = this.pages.filter((p) => p !== page);
    await fetch(`http://127.0.0.1:${this.port}/json/close/${page.targetId}`).catch(() => {});
  }

  // The unpacked extension's ID, read from its isolated world on a YouTube page.
  async getExtensionId() {
    if (this.extensionId) return this.extensionId;
    const page = await this.newPage();
    await page.goto('https://www.youtube.com/', { settle: 0 });
    for (let i = 0; i < 40 && !this.extensionId; i++) {
      const c = [...page.contexts.values()].find((x) => x.origin && x.origin.startsWith('chrome-extension://'));
      if (c) this.extensionId = c.origin.replace('chrome-extension://', '').replace(/\/$/, '');
      else await sleep(250);
    }
    await page.close();
    if (!this.extensionId) throw new Error('Could not find the extension ID (did it load?)');
    return this.extensionId;
  }

  async extensionPage(path = 'popup/popup.html') {
    const id = await this.getExtensionId();
    const page = await this.newPage();
    await page.goto(`chrome-extension://${id}/${path}`, { settle: 300 });
    return page;
  }

  // Replace the stored settings (merged over the extension's defaults).
  async setSettings(partial) {
    const page = await this.extensionPage();
    await page.eval((p) => new Promise((res) => {
      const s = EasyToolSettings.normalize(p);
      chrome.storage.sync.set({ [EasyToolSettings.STORAGE_KEY]: s }, res);
    }), partial);
    await page.close();
  }

  // True if the profile got signed into an account (see launch()).
  signedIn() {
    if (!this.userDir) return false;
    try {
      const prefs = JSON.parse(readFileSync(join(this.userDir, 'Default', 'Preferences'), 'utf8'));
      return (prefs.account_info || []).length > 0 || !!(prefs.sync && prefs.sync.has_setup_completed);
    } catch (_) { return false; }
  }

  async close() {
    for (const p of this.pages) p.conn.close();
    const exited = new Promise((r) => {
      if (this.proc.exitCode !== null) r();
      else { this.proc.once('exit', r); setTimeout(r, 8000); }
    });
    try { this.proc.kill(); } catch (_) {}
    await exited;
    await sleep(300);
    const leaked = this.signedIn();
    // Test profiles hold nothing worth keeping; never leave one on disk.
    if (this.userDir) {
      for (let i = 0; i < 20; i++) {
        try { rmSync(this.userDir, { recursive: true, force: true }); break; } catch (_) { await sleep(500); }
      }
    }
    if (leaked) throw new Error('Test browser signed into an account. Profile deleted; check the sign-in guards in tests/lib/browser.mjs.');
  }
}

export { ROOT };
