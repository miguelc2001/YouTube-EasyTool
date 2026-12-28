import { assert, openWith, DUBBED_VIDEO } from './lib/util.mjs';

const columns = () => {
  const c = document.querySelector('ytd-rich-grid-renderer #contents');
  return c ? getComputedStyle(c).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
};

export default async function (t) {
  const b = await t.browser();

  await t.test('grid shows the chosen number of columns', async () => {
    const page = await openWith(b, { gridEnabled: true, gridColumns: 6, responsiveGrid: false }, DUBBED_VIDEO.channelVideos);
    await page.waitFor(() => document.querySelectorAll('ytd-rich-item-renderer').length > 6);
    assert.equal(await page.eval(columns), 6);
    await b.setSettings({ gridEnabled: true, gridColumns: 3, responsiveGrid: false });
    await page.waitFor(`(${columns})() === 3`, { message: 'live update to 3 columns' });
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('per-page counts: channel pages use their own column count', async () => {
    const page = await openWith(b, { gridEnabled: true, responsiveGrid: false, gridPerPage: true,
      gridColumns: 3, gridColumnsSubscriptions: 5, gridColumnsChannel: 6 }, DUBBED_VIDEO.channelVideos);
    await page.waitFor(() => document.querySelectorAll('ytd-rich-item-renderer').length > 6);
    assert.equal(await page.eval(columns), 6);
    await b.setSettings({ gridEnabled: true, responsiveGrid: false, gridPerPage: false, gridColumns: 3, gridColumnsChannel: 6 });
    await page.waitFor(`(${columns})() === 3`, { message: 'per-page off: Home count everywhere' });
    await page.close();
  }, { live: true });

  await t.test('dynamic scaling caps columns on narrow windows', async () => {
    const page = await openWith(b, { gridEnabled: true, gridColumns: 6, responsiveGrid: true }, DUBBED_VIDEO.channelVideos);
    await page.waitFor(() => document.querySelectorAll('ytd-rich-item-renderer').length > 6);
    await page.setViewport(1000, 900);
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(await page.eval(columns), 4); // the 1100px breakpoint caps at 4
    await page.close();
  }, { live: true });

  await t.test('grid off leaves YouTube\'s layout alone', async () => {
    const page = await openWith(b, { gridEnabled: false }, DUBBED_VIDEO.channelVideos);
    await page.waitFor(() => document.querySelectorAll('ytd-rich-item-renderer').length > 3);
    assert.equal(await page.eval(() => !!document.getElementById('easytool-grid-layout')), false);
    await page.close();
  }, { live: true });

  await t.test('metadata scale zooms card metadata once', async () => {
    const page = await openWith(b, { gridEnabled: true, gridColumns: 4, autoMetadata: false, metadataScale: 120 }, DUBBED_VIDEO.channelVideos);
    const zoom = await page.waitFor(() => {
      const m = document.querySelector('ytd-rich-item-renderer .ytLockupViewModelMetadata');
      return m && getComputedStyle(m).zoom;
    });
    assert.equal(Number(zoom), 1.2);
    // Title font size must be YouTube's own: the zoom alone does the scaling.
    const own = await page.eval(() => {
      const st = document.getElementById('easytool-grid-layout').textContent;
      return /font-size/.test(st);
    });
    assert.equal(own, false);
    await page.close();
  }, { live: true });

  await t.test('Auto leaves the column count and text size to YouTube', async () => {
    const page = await openWith(b, { gridEnabled: true, gridColumns: 1 }, DUBBED_VIDEO.channelVideos);
    await page.waitFor(() => document.querySelectorAll('ytd-rich-item-renderer').length > 6);
    const state = () => page.eval(() => ({
      display: getComputedStyle(document.querySelector('ytd-rich-grid-renderer #contents')).display,
      zoom: Number(getComputedStyle(document.querySelector('ytd-rich-item-renderer .ytLockupViewModelMetadata')).zoom),
    }));
    assert.deepEqual(await state(), { display: 'flex', zoom: 1 });
    // A text size picked by hand still applies.
    await b.setSettings({ gridEnabled: true, gridColumns: 1, autoMetadata: false, metadataScale: 120 });
    await page.waitFor(() => getComputedStyle(document.querySelector('ytd-rich-item-renderer .ytLockupViewModelMetadata')).zoom === '1.2');
    assert.deepEqual(await state(), { display: 'flex', zoom: 1.2 });
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('automatic text size follows YouTube\'s own column count', async () => {
    const page = await openWith(b, { gridEnabled: true, gridColumns: 6, responsiveGrid: false }, DUBBED_VIDEO.channelVideos);
    await page.waitFor(() => document.querySelectorAll('ytd-rich-item-renderer').length > 6);
    const zoomWhenYouTubeShows = (n) => page.eval((n) => {
      document.querySelector('ytd-rich-grid-renderer').style.setProperty('--ytd-rich-grid-items-per-row', n, 'important');
      return Number(Number(getComputedStyle(document.querySelector('ytd-rich-item-renderer .ytLockupViewModelMetadata')).zoom).toFixed(3));
    }, n);
    assert.equal(await zoomWhenYouTubeShows(3), 0.9);
    assert.equal(await zoomWhenYouTubeShows(5), 0.95);
    assert.equal(await zoomWhenYouTubeShows(6), 1);
    await page.close();
  }, { live: true });

  await t.test('square player removes the rounded corners', async () => {
    const url = `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`;
    let page = await openWith(b, { removeBorderRadius: false }, url);
    const rounded = await page.waitFor(() => {
      const p = document.querySelector('ytd-watch-flexy #ytd-player');
      return p && getComputedStyle(p).borderTopLeftRadius;
    });
    await page.close();
    page = await openWith(b, { removeBorderRadius: true }, url);
    const square = await page.waitFor(() => {
      const p = document.querySelector('ytd-watch-flexy #ytd-player');
      return p && getComputedStyle(p).borderTopLeftRadius;
    });
    assert.equal(square, '0px');
    assert.notEqual(rounded, '0px', 'precondition: YouTube rounds the player');
    await page.close();
  }, { live: true });

  await t.test('sidebar thumbnail size resizes watch-page thumbnails', async () => {
    const url = `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`;
    const width = () => {
      const a = document.querySelector('ytd-watch-next-secondary-results-renderer yt-lockup-view-model a.ytLockupViewModelContentImage');
      return a && a.getBoundingClientRect().width;
    };
    const zoom = () => Number(getComputedStyle(document.querySelector(
      'ytd-watch-next-secondary-results-renderer yt-lockup-view-model .ytLockupViewModelMetadata')).zoom);
    let page = await openWith(b, { sidebarThumbnailSize: 100 }, url, { settle: 4000 });
    const normal = await page.waitFor(width);
    assert.equal(await page.eval(zoom), 1);
    await page.close();
    page = await openWith(b, { sidebarThumbnailSize: 50 }, url, { settle: 4000 });
    const small = await page.waitFor(width);
    assert.ok(small < normal * 0.8, `50% thumbnail (${small}px) should be well below default (${normal}px)`);
    assert.equal(await page.eval(zoom), 0.75, 'text shrinks too');
    await b.setSettings({ sidebarThumbnailSize: 130 });
    await page.waitFor(`(${zoom})() === 1`, { message: 'text does not grow with larger thumbnails' });
    await page.close();
  }, { live: true });
}
