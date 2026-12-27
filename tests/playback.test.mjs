import { assert, openWith, fixtureServer, DUBBED_VIDEO } from './lib/util.mjs';

const WATCH = `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`;
const state = () => {
  const p = document.getElementById('movie_player');
  if (!p || !p.getPlaybackRate || p.classList.contains('ad-showing')) return null;
  return { rate: p.getPlaybackRate(), quality: p.getPlaybackQuality(), levels: p.getAvailableQualityLevels() };
};

export default async function (t) {
  // ── Mock watch page ───────────────────────────────────────────────────────
  const server = await fixtureServer();
  const plain = await t.browser({ extension: false });
  const change = (page, settings) => page.eval((s) => document.dispatchEvent(new CustomEvent('easytool-settings', { detail: JSON.stringify(s) })), settings);

  await t.test('with everything off, no timer runs on a watch page', async () => {
    const page = await plain.newPage();
    const off = { originalTitles: false, originalDescriptions: false, originalAudio: false, defaultSpeed: 'off', defaultQuality: 'auto', scrollVolume: false };
    await page.goto(server.url + '/watch?v=AAAAAAAAAAA#' + encodeURIComponent(JSON.stringify({ settings: off })), { settle: 1200 });
    assert.equal(await page.eval(() => timers), 0);
    // Speed and original audio switched on during the video both apply.
    await change(page, { ...off, defaultSpeed: '1.5' });
    assert.equal(await page.eval(() => movie_player.rate), 1.5);
    assert.equal(await page.eval(() => movie_player.track.x.id), 'pt.3');
    await change(page, { ...off, defaultSpeed: '1.5', originalAudio: true });
    assert.equal(await page.eval(() => movie_player.track.x.id), 'en.4');
    await page.close();
  });

  server.close();

  // ── Live YouTube ──────────────────────────────────────────────────────────
  const b = await t.browser();

  await t.test('YouTube defaults are left alone when off', async () => {
    const page = await openWith(b, {}, WATCH, { settle: 5000 });
    // Ads can run first; state() is null until the video itself plays.
    const s = await page.waitFor(state, { timeout: 90000 });
    assert.equal(s.rate, 1);
    await page.close();
  }, { live: true });

  await t.test('default speed applies to the video', async () => {
    const page = await openWith(b, { defaultSpeed: '1.5' }, WATCH, { settle: 3000 });
    await page.waitFor(`(${state})() && (${state})().rate === 1.5`, { timeout: 40000, message: 'speed not 1.5' });
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('default quality picks the best level up to the cap', async () => {
    const page = await openWith(b, { defaultQuality: 'medium' }, WATCH, { settle: 3000 });
    await page.waitFor(`(${state})() && (${state})().quality === 'medium'`, { timeout: 40000, message: 'quality not 360p' });
    await page.close();
  }, { live: true });

  await t.test('a speed changed by hand during the video is kept', async () => {
    const page = await openWith(b, { defaultSpeed: '1.5' }, WATCH, { settle: 3000 });
    await page.waitFor(`(${state})() && (${state})().rate === 1.5`, { timeout: 40000 });
    await page.eval(() => document.getElementById('movie_player').setPlaybackRate(1.25));
    await page.eval(() => document.getElementById('movie_player').pauseVideo());
    await page.eval(() => document.getElementById('movie_player').playVideo());
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal((await page.eval(state)).rate, 1.25);
    await page.close();
  }, { live: true });

  await t.test('changing the setting applies to the open video', async () => {
    const page = await openWith(b, { defaultSpeed: 'off' }, WATCH, { settle: 5000 });
    await page.waitFor(state, { timeout: 30000 });
    await b.setSettings({ defaultSpeed: '2' });
    await page.waitFor(`(${state})().rate === 2`, { timeout: 15000 });
    await page.close();
  }, { live: true });
}
