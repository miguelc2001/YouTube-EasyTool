import { assert, openWith, DUBBED_VIDEO } from './lib/util.mjs';

const WATCH = `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`;

// The playing track's ID (e.g. "pt.3" dub, "en.4" original), found by shape
// the same way the extension does.
const trackId = () => {
  const p = document.getElementById('movie_player');
  if (!p || !p.getAudioTrack) return null;
  const t = p.getAudioTrack();
  for (const k of Object.keys(t || {})) {
    const v = t[k];
    if (v && typeof v === 'object' && typeof v.id === 'string' && /\.\d+$/.test(v.id)) return v.id;
  }
  return null;
};

export default async function (t) {
  const b = await t.browser();

  await t.test('YouTube plays the dub when the setting is off', async () => {
    const page = await openWith(b, { originalAudio: false }, WATCH, { settle: 6000 });
    const id = await page.waitFor(trackId, { timeout: 20000 });
    assert.match(id, /\.3$/, 'precondition: a pt-PT visitor gets a dubbed track');
    await page.close();
  }, { live: true });

  await t.test('original audio switches to the original track', async () => {
    const page = await openWith(b, { originalAudio: true }, WATCH, { settle: 3000 });
    await page.waitFor(`(${trackId})() === 'en.4'`, { timeout: 20000, message: 'track did not switch to en.4' });
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('switches again after navigating to another dubbed video', async () => {
    const page = await openWith(b, { originalAudio: true }, WATCH, { settle: 3000 });
    await page.waitFor(`(${trackId})() === 'en.4'`, { timeout: 20000 });
    // A dubbed MrBeast video from Up next ("Dobragem" badge), opened in-app.
    const href = await page.waitFor(() => {
      const cards = [...document.querySelectorAll('ytd-watch-next-secondary-results-renderer yt-lockup-view-model')];
      const dubbed = cards.find((c) => /MrBeast/.test(c.textContent) && /Dobragem/.test(c.textContent));
      const a = dubbed && dubbed.querySelector('a.ytLockupMetadataViewModelTitle');
      return a && a.getAttribute('href');
    }, { timeout: 15000, message: 'no dubbed MrBeast video in Up next' });
    await page.click(`a.ytLockupMetadataViewModelTitle[href="${href}"]`);
    const nextId = new URLSearchParams(href.split('?')[1]).get('v');
    await page.waitFor((v) => new URLSearchParams(location.search).get('v') === v, { args: [nextId] });
    await page.waitFor(`(${trackId})() && (${trackId})().endsWith('.4')`, { timeout: 20000, message: 'second video kept the dub' });
    await page.close();
  }, { live: true });

  await t.test('a track picked by hand afterwards is respected', async () => {
    const page = await openWith(b, { originalAudio: true }, WATCH, { settle: 3000 });
    await page.waitFor(`(${trackId})() === 'en.4'`, { timeout: 20000 });
    // The user picks the Portuguese dub from YouTube's menu.
    await page.eval(() => {
      const p = document.getElementById('movie_player');
      const pt = p.getAvailableAudioTracks().find((t) => Object.values(t).some((v) => v && v.id === 'pt.3'));
      p.setAudioTrack(pt);
    });
    await page.waitFor(`(${trackId})() === 'pt.3'`);
    await new Promise((r) => setTimeout(r, 4000));
    assert.equal(await page.eval(trackId), 'pt.3');
    await page.close();
  }, { live: true });
}
