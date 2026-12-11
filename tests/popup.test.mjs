import { assert } from './lib/util.mjs';

export default async function (t) {
  const b = await t.browser();

  await t.test('popup reflects stored settings', async () => {
    await b.setSettings({ hideShorts: true, gridColumns: 7, gridEnabled: true });
    const page = await b.extensionPage();
    await page.waitFor(() => document.body.classList.contains('interactive'));
    const state = await page.eval(() => ({
      shorts: document.getElementById('shorts-toggle').checked,
      columns: document.getElementById('column-value').textContent,
      version: document.getElementById('version').textContent,
    }));
    assert.equal(state.shorts, true);
    assert.equal(state.columns, '7');
    assert.match(state.version, /^v\d+\.\d+\.\d+$/);
    await page.close();
  }, { live: true });

  await t.test('toggling in the popup writes normalized settings', async () => {
    await b.setSettings({});
    const page = await b.extensionPage();
    await page.waitFor(() => document.body.classList.contains('interactive'));
    await page.click('#titles-toggle + .toggle-track');
    const stored = await page.waitFor(() => new Promise((res) =>
      chrome.storage.sync.get('settings', (r) => res(r.settings && r.settings.originalTitles === true && r.settings))));
    assert.equal(stored.originalTitles, true);
    assert.equal('savedThumbnailSize' in stored, false);
    await page.close();
  }, { live: true });
}
