import { assert, openWith } from './lib/util.mjs';

const SEARCH = 'https://www.youtube.com/results?search_query=minecraft';
const firstShortHref = () => {
  const a = document.querySelector('ytm-shorts-lockup-view-model-v2 a[href^="/shorts/"], ytm-shorts-lockup-view-model a[href^="/shorts/"]');
  return a && a.getAttribute('href');
};

export default async function (t) {
  const b = await t.browser();
  let shortId = null;

  await t.test('without the setting, a Short link opens the Shorts player', async () => {
    const page = await openWith(b, { shortsInPlayer: false }, SEARCH, { settle: 4000 });
    const href = await page.waitFor(firstShortHref, { timeout: 20000 });
    shortId = href.match(/\/shorts\/([\w-]{11})/)[1];
    await page.click(`a[href="${href}"]`);
    await page.waitFor(() => location.pathname.startsWith('/shorts/'), { message: 'did not open /shorts/' });
    await page.close();
  }, { live: true });

  await t.test('clicking a Short link opens the regular player', async () => {
    const page = await openWith(b, { shortsInPlayer: true }, SEARCH, { settle: 4000 });
    const href = await page.waitFor(firstShortHref, { timeout: 20000 });
    const id = href.match(/\/shorts\/([\w-]{11})/)[1];
    await page.click(`a[href="${href}"]`);
    await page.waitFor((v) => location.pathname === '/watch' && new URLSearchParams(location.search).get('v') === v,
      { args: [id], timeout: 20000, message: 'did not open /watch' });
    await page.waitFor(() => !!(document.getElementById('movie_player') && document.querySelector('ytd-watch-flexy')));
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('a direct /shorts/ URL redirects to the regular player', async () => {
    assert.ok(shortId, 'a Short ID from the first test');
    const page = await openWith(b, { shortsInPlayer: true }, `https://www.youtube.com/shorts/${shortId}`, { settle: 2000 });
    await page.waitFor((v) => location.pathname === '/watch' && new URLSearchParams(location.search).get('v') === v,
      { args: [shortId], timeout: 20000 });
    await page.close();
  }, { live: true });

  await t.test('the Shorts tab still works as a Shorts feed', async () => {
    const page = await openWith(b, { shortsInPlayer: true }, SEARCH, { settle: 3000 });
    // In-app navigation to the Shorts tab (as from the side menu).
    await page.eval(() => {
      const a = document.createElement('a');
      a.href = '/shorts';
      document.body.append(a);
      a.click();
    });
    await new Promise((r) => setTimeout(r, 6000));
    assert.match(await page.eval(() => location.pathname), /^\/shorts/);
    await page.close();
  }, { live: true });
}
