import { assert, openWith } from './lib/util.mjs';

const SEARCH = 'https://www.youtube.com/results?search_query=minecraft';

// Counts of visible things on the search results page.
const visible = () => {
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none';
  const shortsShelves = [...document.querySelectorAll('grid-shelf-view-model')]
    .filter((s) => s.querySelector('ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2'));
  return {
    shelves: shortsShelves.length,
    shelvesShown: shortsShelves.filter(shown).length,
    videosShown: [...document.querySelectorAll('ytd-video-renderer')].filter(shown).length,
    shortsCardsShown: [...document.querySelectorAll('ytd-video-renderer')].filter((v) => shown(v) && v.querySelector('a[href^="/shorts/"]')).length,
  };
};

export default async function (t) {
  const b = await t.browser();

  await t.test('Shorts shelves show when the filter is off', async () => {
    const page = await openWith(b, { hideShorts: false }, SEARCH);
    const v = await page.waitFor(`(${visible})().shelves > 0 && (${visible})()`, { timeout: 20000 });
    assert.ok(v.shelvesShown > 0, 'precondition: search shows a Shorts shelf');
    await page.close();
  }, { live: true });

  await t.test('hide Shorts removes Shorts shelves but keeps videos', async () => {
    const page = await openWith(b, { hideShorts: true }, SEARCH);
    const v = await page.waitFor(`(${visible})().shelves > 0 && (${visible})()`, { timeout: 20000 });
    assert.equal(v.shelvesShown, 0);
    assert.equal(v.shortsCardsShown, 0);
    assert.ok(v.videosShown > 3, 'regular videos still shown');
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });
}
