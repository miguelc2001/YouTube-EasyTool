// Renders the popup to PNG, as it looks in the toolbar.
//   node tools/screenshot-popup.mjs [outDir] [--settings '{"gridEnabled":true}']
// Writes popup-<tab>-<dark|light>.png for every tab.

import { mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { Browser } from '../tests/lib/browser.mjs';

const args = process.argv.slice(2);
const outDir = resolve(args.find((a) => !a.startsWith('--') && !a.startsWith('{')) || 'docs/screens');
const sIdx = args.indexOf('--settings');
const settings = sIdx >= 0 ? JSON.parse(args[sIdx + 1]) : {
  gridEnabled: true, gridColumns: 5, hideShorts: true, originalTitles: true, sidebarThumbnailSize: 85,
};
const onlyTab = (args.find((a) => a.startsWith('--tab=')) || '').slice(6);

mkdirSync(outDir, { recursive: true });
const b = await Browser.launch({ profile: 'screenshots' });
try {
  await b.setSettings(settings);
  const page = await b.extensionPage('popup/popup.html?view=popup');
  await page.setViewport(340, 600, 2);
  const tabs = await page.eval(() => [...document.querySelectorAll('.tab')].map((t) => t.id.replace('tab-', '')));
  for (const scheme of ['dark', 'light']) {
    await page.conn.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    for (const tab of tabs) {
      if (onlyTab && tab !== onlyTab) continue;
      await page.eval((id) => document.getElementById('tab-' + id).click(), tab);
      await page.eval(() => document.activeElement && document.activeElement.blur());
      const height = await page.eval(() => Math.ceil(document.body.getBoundingClientRect().height));
      await page.setViewport(340, height, 2); // the whole tab, without a scrollbar
      const file = join(outDir, `popup-${tab}-${scheme}.png`);
      await page.screenshot(file, { x: 0, y: 0, width: 340, height });
      console.log(file);
    }
  }
} finally {
  await b.close();
}
