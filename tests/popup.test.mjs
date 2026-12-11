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
    // Feed: grid + Shorts (the column count is part of the grid). Watch: none. Language: titles.
    assert.deepEqual(counts.slice(0, 3), [2, 0, 1]);
    assert.match(await page.eval(() => document.getElementById('status').textContent), /^3 tweaks on$/);
    await page.close();
  }, { live: true });

  await t.test('dependent rows are disabled while their parent is off', async () => {
    await b.setSettings({ gridEnabled: false });
    const page = await b.extensionPage('popup/popup.html?view=popup');
    await page.waitFor(ready);
    assert.equal(await page.eval(() => document.getElementById('ctl-gridColumns').disabled), true);
    await page.click('#ctl-gridEnabled');
    await page.waitFor(() => !document.getElementById('ctl-gridColumns').disabled);
    // Auto text size on: the manual size slider stays disabled.
    assert.equal(await page.eval(() => document.getElementById('ctl-metadataScale').disabled), true);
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
}
