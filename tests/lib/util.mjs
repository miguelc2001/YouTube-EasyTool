// Shared test helpers.

import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname } from 'node:path';
import vm from 'node:vm';
import { ROOT } from './browser.mjs';

export { default as assert } from 'node:assert/strict';

// A dubbed, creator-translated MrBeast video. For a pt-PT visitor YouTube
// shows a Portuguese title/description and plays a Portuguese dub.
export const DUBBED_VIDEO = {
  id: '6C-xmYnZ_Rc',
  title: 'Drive Around Earth In Lamborghini, Keep It!',
  channelVideos: 'https://www.youtube.com/@MrBeast/videos',
};

// Load shared/settings.js in a sandbox, the way the browser does.
export function loadSettingsModule() {
  const sandbox = { globalThis: {} };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(readFileSync(join(ROOT, 'shared/settings.js'), 'utf8'), sandbox);
  return sandbox.EasyToolSettings;
}

export function manifest() {
  return JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
}

// Serves tests/fixtures/* and the extension's own files (under /ext/).
export function fixtureServer() {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file;
    if (url.pathname.startsWith('/ext/')) file = join(ROOT, url.pathname.slice(5));
    else if (url.pathname === '/watch') file = join(ROOT, 'tests/fixtures/watch.html'); // mock watch page
    else file = join(ROOT, 'tests/fixtures', url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
    if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() });
  }));
}

// Open a YouTube page with the given settings stored beforehand.
export async function openWith(browser, settings, url, { settle = 3000 } = {}) {
  await browser.setSettings(settings);
  const page = await browser.newPage();
  await page.goto(url, { settle });
  return page;
}
