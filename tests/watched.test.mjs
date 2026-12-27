import { assert, openWith, fixtureServer, DUBBED_VIDEO } from './lib/util.mjs';

export default async function (t) {
  // ── Mock feed: logged-out sessions never show watch progress ──────────────
  const server = await fixtureServer();
  const plain = await t.browser({ extension: false });
  const open = async (settings) => {
    const page = await plain.newPage();
    await page.goto(server.url + '/watched.html#' + encodeURIComponent(JSON.stringify(settings)), { settle: 400 });
    return page;
  };

  await t.test('off: nothing is filtered', async () => {
    const page = await open({ hideWatched: false });
    assert.deepEqual(await page.eval(() => state()), { w95: 'shown', w50: 'shown', unwatched: 'shown', old90: 'shown', history: 'shown' });
    await page.close();
  });

  await t.test('hides videos watched past the threshold, in both card styles, not in History', async () => {
    const page = await open({ hideWatched: true, watchedThreshold: 80 });
    assert.deepEqual(await page.eval(() => state()), { w95: 'hidden', w50: 'shown', unwatched: 'shown', old90: 'hidden', history: 'shown' });
    await page.close();
  });

  await t.test('a lower threshold also catches half-watched videos', async () => {
    const page = await open({ hideWatched: true, watchedThreshold: 50 });
    assert.equal((await page.eval(() => state())).w50, 'hidden');
    await page.close();
  });

  await t.test('faded mode dims instead of hiding', async () => {
    const page = await open({ hideWatched: true, watchedMode: 'dim', watchedThreshold: 80 });
    assert.deepEqual(await page.eval(() => state()), { w95: 'dim', w50: 'shown', unwatched: 'shown', old90: 'dim', history: 'shown' });
    await page.close();
  });

  await t.test('a recycled card is re-evaluated', async () => {
    const page = await open({ hideWatched: true, watchedThreshold: 80 });
    await page.eval(() => recycle());
    await page.waitFor(() => state().unwatched === 'hidden');
    await page.close();
  });

  await t.test('a bar that appears, grows, shrinks or goes away updates its card', async () => {
    const page = await open({ hideWatched: true, watchedThreshold: 80 });
    const is = (id, want) => page.waitFor((id, want) => state()[id] === want, { args: [id, want], timeout: 3000, message: `${id} not ${want}` });
    await page.eval(() => { document.querySelector('#w50 [class$="Segment"]').style.width = '85%'; });
    await is('w50', 'hidden');
    await page.eval(() => { document.querySelector('#w50 [class$="Segment"]').style.width = '20%'; });
    await is('w50', 'shown');
    await page.eval(() => document.querySelector('#w95 yt-thumbnail-overlay-progress-bar-view-model').remove());
    await is('w95', 'shown');
    // A new shelf with a watched card inside, two levels down.
    await page.eval(() => {
      const shelf = document.createElement('div');
      const copy = document.getElementById('old90').cloneNode(true);
      copy.removeAttribute('data-easytool-watched');
      copy.id = 'unwatched';
      document.getElementById('unwatched').remove();
      shelf.append(copy);
      document.getElementById('contents').append(shelf);
    });
    await is('unwatched', 'hidden');
    await page.close();
  });

  await t.test('changes outside video cards cause no scan', async () => {
    const page = await open({ hideWatched: true, watchedThreshold: 80 });
    const scans = await page.eval(async () => {
      let n = 0;
      const all = document.querySelectorAll;
      document.querySelectorAll = function (s) { n++; return all.call(this, s); };
      const real = window.setTimeout;
      window.setTimeout = (...a) => { n++; return real(...a); };
      for (let i = 0; i < 5; i++) {
        const div = document.createElement('div');
        document.body.append(div);
        div.style.width = '100%';
        await new Promise((r) => real(r, 100));
      }
      return n;
    });
    assert.equal(scans, 0);
    await page.close();
  });

  server.close();

  // ── Live: no progress bars logged out, so nothing may disappear ───────────
  const b = await t.browser();

  await t.test('unwatched videos on a channel page stay visible', async () => {
    const page = await openWith(b, { hideWatched: true, watchedThreshold: 10 }, DUBBED_VIDEO.channelVideos, { settle: 5000 });
    const r = await page.waitFor(() => {
      const items = [...document.querySelectorAll('ytd-rich-item-renderer')];
      return items.length > 6 && { total: items.length, hidden: items.filter((i) => getComputedStyle(i).display === 'none').length };
    });
    assert.equal(r.hidden, 0);
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });
}
