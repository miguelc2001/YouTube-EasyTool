import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assert } from './lib/util.mjs';

const ready = () => document.body.classList.contains('ready');

export default async function (t) {
  const b = await t.browser();

  await t.test('popup reflects stored settings', async () => {
    await b.setSettings({ hideShorts: true, gridColumns: 7, gridEnabled: true });
    const page = await b.extensionPage('popup/popup.html?view=popup');
    await page.waitFor(ready);
    const state = await page.eval(() => ({
      shorts: document.getElementById('ctl-hideShorts').checked,
      columns: document.querySelector('#ctl-gridColumns').closest('.row').querySelector('.value').textContent,
      version: document.getElementById('version').textContent,
    }));
    assert.equal(state.shorts, true);
    assert.equal(state.columns, '7');
    assert.match(state.version, /^v\d+\.\d+\.\d+$/);
    await page.close();
  }, { live: true });

  await t.test('tab badges count the tweaks switched on', async () => {
    await b.setSettings({ hideShorts: true, gridEnabled: true, gridColumns: 6, originalTitles: true });
    const page = await b.extensionPage('popup/popup.html?view=popup');
    await page.waitFor(ready);
    const counts = await page.eval(() => [...document.querySelectorAll('.tab')].map((t) => {
      const c = t.querySelector('.tab-count');
      return c.hidden ? 0 : Number(c.textContent);
    }));
    // Layout: grid (the column count is part of it). Feed: Shorts. Watch: none. Language: titles.
    assert.deepEqual(counts.slice(0, 4), [1, 1, 0, 1]);
    assert.match(await page.eval(() => document.getElementById('status').textContent), /^3 tweaks on$/);
    await page.close();
  }, { live: true });

  await t.test('dependent rows are disabled while their parent is off', async () => {
    await b.setSettings({ gridEnabled: false });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=layout');
    await page.waitFor(ready);
    assert.equal(await page.eval(() => document.getElementById('ctl-gridColumns').disabled), true);
    await page.click('#ctl-gridEnabled');
    await page.waitFor(() => !document.getElementById('ctl-gridColumns').disabled);
    // Auto text size on: the manual size slider stays disabled.
    assert.equal(await page.eval(() => document.getElementById('ctl-metadataScale').disabled), true);
    await page.close();
  }, { live: true });

  await t.test('the lowest column count reads Auto', async () => {
    await b.setSettings({ gridEnabled: true, gridColumns: 2 });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=layout');
    await page.waitFor(ready);
    assert.equal(await page.eval(() => document.getElementById('ctl-responsiveGrid').disabled), false);
    const shown = await page.eval(() => {
      const input = document.getElementById('ctl-gridColumns');
      input.value = input.min;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
      return [input.closest('.row').querySelector('.value').textContent, input.getAttribute('aria-valuetext'),
        document.getElementById('ctl-responsiveGrid').disabled];
    });
    assert.deepEqual(shown, ['Auto', 'Auto', true]);
    await page.waitFor(() => new Promise((res) => chrome.storage.sync.get('settings', (r) => res(r.settings.gridColumns === 1))));
    await page.close();
  }, { live: true });

  await t.test('toggling writes normalized settings', async () => {
    await b.setSettings({});
    const page = await b.extensionPage('popup/popup.html?view=popup');
    await page.waitFor(ready);
    await page.eval(() => document.getElementById('tab-language').click());
    await page.click('#ctl-originalTitles');
    const stored = await page.waitFor(() => new Promise((res) =>
      chrome.storage.sync.get('settings', (r) => res(r.settings && r.settings.originalTitles === true && r.settings))));
    assert.equal(stored.originalTitles, true);
    assert.equal('savedThumbnailSize' in stored, false);
    await page.close();
  }, { live: true });

  await t.test('keyboard arrows move between tabs and the choice is remembered', async () => {
    const page = await b.extensionPage('popup/popup.html?view=popup');
    await page.waitFor(ready);
    await page.eval(() => document.getElementById('tab-feed').click());
    await page.eval(() => {
      document.getElementById('tab-feed').focus();
      document.getElementById('tabs').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    assert.equal(await page.eval(() => document.activeElement.id), 'tab-watch');
    assert.equal(await page.eval(() => document.getElementById('panel-watch').hidden), false);
    await page.reload({ settle: 300 });
    assert.equal(await page.eval(() => document.getElementById('tab-watch').getAttribute('aria-selected')), 'true');
    await page.close();
  }, { live: true });

  await t.test('per-page sliders appear only when per-page counts are on', async () => {
    await b.setSettings({ gridEnabled: true, gridPerPage: false });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=layout');
    await page.waitFor(ready);
    const rowOf = (id) => document.getElementById(id).closest('.row');
    assert.equal(await page.eval((f) => eval(f)('ctl-gridColumnsChannel').hidden, rowOf.toString()), true);
    await page.click('#ctl-gridPerPage');
    await page.waitFor((f) => !eval(f)('ctl-gridColumnsChannel').hidden, { args: [rowOf.toString()] });
    assert.equal(await page.eval((f) => eval(f)('ctl-gridColumns').querySelector('.row-label').textContent, rowOf.toString()), 'Home');
    await page.close();
  }, { live: true });

  await t.test('export writes the current settings to a JSON file', async () => {
    await b.setSettings({ hideShorts: true, gridColumns: 6 });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=settings');
    await page.waitFor(ready);
    const file = await page.eval(() => new Promise((res) => {
      const orig = URL.createObjectURL;
      URL.createObjectURL = (blob) => { blob.text().then(res); return orig.call(URL, blob); };
      HTMLAnchorElement.prototype.click = function () {}; // no real download
      document.getElementById('action-export').click();
    }));
    const data = JSON.parse(file);
    assert.equal(data.app, 'youtube-easytool');
    assert.equal(data.settings.hideShorts, true);
    assert.equal(data.settings.gridColumns, 6);
    await page.close();
  }, { live: true });

  await t.test('import applies a file and rejects anything else', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'easytool-'));
    try {
      const good = join(dir, 'good.json');
      writeFileSync(good, JSON.stringify({ app: 'youtube-easytool', settings: { hideMixes: true, gridColumns: 99, evil: '<img onerror=x>' } }));
      const bad = join(dir, 'bad.json');
      writeFileSync(bad, '{"something": "else"}');
      const junk = join(dir, 'junk.json');
      writeFileSync(junk, 'not json at all');
      const inherited = join(dir, 'inherited.json');
      writeFileSync(inherited, '{"constructor": 1, "toString": 2}');

      await b.setSettings({ hideShorts: true });
      const page = await b.extensionPage('popup/popup.html?view=popup&tab=settings');
      await page.waitFor(ready);
      const pick = async (path) => {
        const { root } = await page.conn.send('DOM.getDocument');
        const { nodeId } = await page.conn.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
        await page.conn.send('DOM.setFileInputFiles', { nodeId, files: [path] });
        await page.eval(() => document.querySelector('input[type=file]').dispatchEvent(new Event('change')));
        return page.waitFor(() => document.getElementById('note').textContent);
      };

      assert.match(await pick(junk), /not an EasyTool settings file/);
      await page.eval(() => { document.getElementById('note').textContent = ''; });
      assert.match(await pick(bad), /not an EasyTool settings file/);
      await page.eval(() => { document.getElementById('note').textContent = ''; });
      assert.match(await pick(inherited), /not an EasyTool settings file/);
      assert.equal(await page.eval(() => new Promise((res) => chrome.storage.sync.get('settings', (r) => res(r.settings.hideShorts)))), true, 'nothing changed');
      await page.eval(() => { document.getElementById('note').textContent = ''; });
      assert.equal(await pick(good), 'Settings imported.');

      const stored = await page.waitFor(() => new Promise((res) =>
        chrome.storage.sync.get('settings', (r) => res(r.settings && r.settings.hideMixes === true && r.settings))));
      assert.equal(stored.gridColumns, 8, 'clamped');
      assert.equal('evil' in stored, false, 'unknown keys dropped');
      await page.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, { live: true });

  await t.test('reset needs a second click, then turns everything off', async () => {
    await b.setSettings({ hideShorts: true, originalTitles: true });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=settings');
    await page.waitFor(ready);
    await page.eval(() => document.getElementById('action-reset').click());
    assert.equal(await page.eval(() => document.getElementById('action-reset').textContent), 'Confirm reset');
    let stored = await page.eval(() => new Promise((res) => chrome.storage.sync.get('settings', (r) => res(r.settings))));
    assert.equal(stored.hideShorts, true, 'one click changes nothing');
    await page.eval(() => document.getElementById('action-reset').click());
    stored = await page.waitFor(() => new Promise((res) =>
      chrome.storage.sync.get('settings', (r) => res(r.settings && r.settings.hideShorts === false && r.settings))));
    assert.equal(stored.originalTitles, false);
    assert.equal(await page.eval(() => document.getElementById('status').textContent), 'YouTube as it comes');
    assert.equal(await page.waitFor(() => document.getElementById('note').textContent), 'Every tweak is off.');
    await page.close();
  }, { live: true });

  await t.test('pause keeps every setting and resume brings them back', async () => {
    await b.setSettings({ hideShorts: true, originalTitles: true });
    const page = await b.extensionPage('popup/popup.html?view=popup');
    await page.waitFor(ready);
    const stored = (paused) => page.waitFor((p) => new Promise((res) =>
      chrome.storage.sync.get('settings', (r) => res(r.settings && r.settings.paused === p && r.settings))), { args: [paused] });
    const status = () => page.eval(() => document.getElementById('status').textContent);
    await page.click('#pause');
    let s = await stored(true);
    assert.equal(s.hideShorts, true);
    assert.equal(s.originalTitles, true);
    assert.match(await status(), /^Paused/);
    assert.equal(await page.eval(() => document.getElementById('pause').textContent), 'Resume');
    await page.click('#pause');
    s = await stored(false);
    assert.equal(s.hideShorts, true);
    assert.match(await status(), /^2 tweaks on$/);
    await page.close();
  }, { live: true });

  await t.test('an export made while paused does not carry the pause', async () => {
    await b.setSettings({ hideShorts: true, paused: true });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=settings');
    await page.waitFor(ready);
    const file = await page.eval(() => new Promise((res) => {
      const orig = URL.createObjectURL;
      URL.createObjectURL = (blob) => { blob.text().then(res); return orig.call(URL, blob); };
      HTMLAnchorElement.prototype.click = function () {}; // no real download
      document.getElementById('action-export').click();
    }));
    const { settings } = JSON.parse(file);
    assert.equal(settings.hideShorts, true);
    assert.equal('paused' in settings, false);
    await page.close();
  }, { live: true });

  await t.test('a failed save says so instead of reporting success', async () => {
    await b.setSettings({ hideShorts: true });
    const page = await b.extensionPage('popup/popup.html?view=popup&tab=settings');
    await page.waitFor(ready);
    await page.eval(() => {
      // Larger than one stored item may be, so the browser refuses it.
      const set = chrome.storage.sync.set.bind(chrome.storage.sync);
      chrome.storage.sync.set = (items, done) => set({ ...items, tooBig: 'x'.repeat(10000) }, done);
      document.getElementById('action-reset').click();
      document.getElementById('action-reset').click();
    });
    assert.match(await page.waitFor(() => document.getElementById('note').textContent), /^Could not save/);
    assert.equal(await page.eval(() => document.getElementById('note').dataset.tone), 'error');
    await page.close();
  }, { live: true });
}
