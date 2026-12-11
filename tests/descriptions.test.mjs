import { assert, openWith, fixtureServer, DUBBED_VIDEO } from './lib/util.mjs';

const WATCH = `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`;
const ORIGINAL_START = 'Want a chance to win this Lambo?';

const snippet = () => {
  const s = document.querySelector('#description-inline-expander #snippet-text yt-attributed-string > span');
  return s && s.textContent;
};
const expanded = () => {
  const s = document.querySelector('#description-inline-expander #expanded yt-attributed-string > span');
  return s && s.textContent;
};

export default async function (t) {
  // ── Mock watch page ───────────────────────────────────────────────────────
  const server = await fixtureServer();
  const plain = await t.browser({ extension: false });

  await t.test('timestamps seek the player, hashtags and URLs link, other schemes stay text', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/watch?v=AAAAAAAAAAA', { settle: 200 });
    await page.waitFor(() => document.querySelector('#expanded span').textContent.startsWith('Intro line'));
    const links = await page.eval(() => [...document.querySelectorAll('#expanded span a')].map((a) => [a.textContent, a.getAttribute('href')]));
    assert.deepEqual(links, [
      ['0:00', '/watch?v=AAAAAAAAAAA&t=0s'],
      ['1:05:30', '/watch?v=AAAAAAAAAAA&t=3930s'],
      ['https://example.com/page', 'https://example.com/page'],
      ['#Tag1', '/hashtag/tag1'],
    ]);
    await page.eval(() => [...document.querySelectorAll('#expanded span a')][1].click());
    assert.deepEqual(await page.eval(() => window.seeks), [3930]);
    // The snippet gets a short excerpt, not the full text.
    assert.ok((await page.eval(() => document.querySelector('#snippet-text span').textContent)).startsWith('Intro line'));
    await page.close();
  });

  server.close();

  // ── Live YouTube ──────────────────────────────────────────────────────────
  const b = await t.browser();

  await t.test('YouTube shows a translated description when off', async () => {
    const page = await openWith(b, { originalDescriptions: false }, WATCH, { settle: 5000 });
    const text = await page.waitFor(snippet);
    assert.ok(!text.startsWith(ORIGINAL_START), 'precondition: description is translated');
    await page.close();
  }, { live: true });

  await t.test('collapsed and expanded descriptions are the original', async () => {
    const page = await openWith(b, { originalDescriptions: true }, WATCH, { settle: 5000 });
    await page.waitFor(`((${snippet})() || '').startsWith(${JSON.stringify(ORIGINAL_START)})`, { message: 'snippet not original' });
    // The excerpt stays short so YouTube's "more" button keeps its place.
    const len = await page.eval(snippet);
    assert.ok(len.length < 400, `snippet excerpt is short (${len.length} chars)`);

    await page.eval(() => document.querySelector('#description-inline-expander #expand').click());
    await page.waitFor(`((${expanded})() || '').startsWith(${JSON.stringify(ORIGINAL_START)})`, { message: 'expanded not original' });
    const full = await page.eval(() => {
      const d = document.getElementById('movie_player').getPlayerResponse().videoDetails.shortDescription;
      return d.replace(/\s+/g, ' ').trim();
    });
    assert.equal((await page.eval(expanded)).replace(/\s+/g, ' ').trim(), full);
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('links in the original description are safe and clickable', async () => {
    const page = await openWith(b, { originalDescriptions: true }, WATCH, { settle: 5000 });
    await page.eval(() => document.querySelector('#description-inline-expander #expand').click());
    await page.waitFor(`((${expanded})() || '').startsWith(${JSON.stringify(ORIGINAL_START)})`);
    const links = await page.eval(() => [...document.querySelectorAll('#description-inline-expander #expanded yt-attributed-string > span a')]
      .map((a) => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel, text: a.textContent })));
    const external = links.filter((l) => /^https?:/.test(l.href));
    assert.ok(external.length >= 3, 'URLs became links');
    for (const l of external) {
      assert.equal(l.target, '_blank');
      assert.match(l.rel, /noopener/);
      assert.ok(!/[.,)]$/.test(l.href), `no trailing punctuation in ${l.href}`);
    }
    assert.ok(links.every((l) => /^(https?:|\/watch\?|\/hashtag\/)/.test(l.href)), 'only http(s), timestamp and hashtag links');
    await page.close();
  }, { live: true });
}
