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

  await t.test('timestamps seek the player, hashtags link, other schemes stay text', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/watch?v=AAAAAAAAAAA', { settle: 200 });
    await page.waitFor(() => document.querySelector('#expanded span').textContent.startsWith('Intro line'));
    const links = await page.eval(() => [...document.querySelectorAll('#expanded span a')].map((a) => [a.textContent, a.getAttribute('href')]));
    assert.deepEqual(links, [
      ['0:00', '/watch?v=AAAAAAAAAAA&t=0s'],
      ['1:05:30', '/watch?v=AAAAAAAAAAA&t=3930s'],
      ['#Tag1', '/hashtag/tag1'],
    ]);
    await page.eval(() => [...document.querySelectorAll('#expanded span a')][1].click());
    assert.deepEqual(await page.eval(() => window.seeks), [3930]);
    // The snippet gets a short excerpt, not the full text.
    assert.ok((await page.eval(() => document.querySelector('#snippet-text span').textContent)).startsWith('Intro line'));
    await page.close();
  });

  // Opens the mock page with a description and what YouTube rendered for it.
  const REDIRECT = 'https://www.youtube.com/redirect?event=video_description';
  const openMock = async (description, expandedHtml) => {
    const page = await plain.newPage();
    await page.goto(server.url + '/watch?v=AAAAAAAAAAA#' + encodeURIComponent(JSON.stringify({ description, expanded: expandedHtml })), { settle: 200 });
    await page.waitFor((d) => document.querySelector('#expanded span').textContent === d, { args: [description] });
    page.links = () => page.eval(() => [...document.querySelectorAll('#expanded span a')].map((a) => [a.textContent, a.getAttribute('href')]));
    return page;
  };

  await t.test('external links keep the address YouTube gave them', async () => {
    const theirs = `${REDIRECT}&redir_token=abc&q=https%3A%2F%2Fexample.com%2Fpage%3Fa%3D1%26b%3D2&v=AAAAAAAAAAA`;
    const page = await openMock('See https://example.com/page?a=1&b=2, or https://other.example and https://youtu.be/BBBBBBBBBBB #Tag',
      `Ver <a href="${theirs.replaceAll('&', '&amp;')}">https://example.com/page?a=...</a>`);
    const want = [
      ['https://example.com/page?a=1&b=2', theirs],
      ['https://other.example', `${REDIRECT}&q=https%3A%2F%2Fother.example%2F`], // not in the translation
      ['https://youtu.be/BBBBBBBBBBB', 'https://youtu.be/BBBBBBBBBBB'],
      ['#Tag', '/hashtag/tag'],
    ];
    assert.deepEqual(await page.links(), want);
    // YouTube changes part of the text: the addresses are still known.
    await page.eval(() => document.querySelector('#expanded span').prepend('Mais '));
    await page.waitFor(() => document.querySelector('#expanded span').textContent.startsWith('See'));
    assert.deepEqual(await page.links(), want);
    // YouTube renders it again, now without external links.
    await page.eval(() => { document.querySelector('#expanded span').textContent = 'Ver isto'; });
    await page.waitFor(() => document.querySelector('#expanded span').textContent.startsWith('See'));
    assert.deepEqual(await page.links(), want.slice(2));
    await page.close();
  });

  await t.test('external URLs stay text when YouTube links none', async () => {
    const page = await openMock('0:10 Site: https://example.com/page.', 'Ver https://example.com/page e <a href="/channel/UC1">@canal</a>');
    assert.deepEqual(await page.links(), [['0:10', '/watch?v=AAAAAAAAAAA&t=10s']]);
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

  await t.test('links in the original description go through YouTube and are clickable', async () => {
    const page = await openWith(b, { originalDescriptions: true }, WATCH, { settle: 5000 });
    await page.eval(() => document.querySelector('#description-inline-expander #expand').click());
    await page.waitFor(`((${expanded})() || '').startsWith(${JSON.stringify(ORIGINAL_START)})`);
    const links = await page.eval(() => [...document.querySelectorAll('#description-inline-expander #expanded yt-attributed-string > span a')]
      .map((a) => ({ href: a.getAttribute('href'), target: a.target, rel: a.rel, text: a.textContent })));
    const external = links.filter((l) => /^https?:/.test(l.href));
    assert.ok(external.length >= 3, 'URLs became links');
    assert.ok(external.some((l) => l.href.includes('redir_token=')), 'YouTube\'s own addresses are reused');
    for (const l of external) {
      assert.equal(l.target, '_blank');
      assert.match(l.rel, /noopener/);
      assert.ok(!/[.,)]$/.test(l.text), `no trailing punctuation in ${l.text}`);
      const url = new URL(l.href);
      if (/(^|\.)youtube\.com$/.test(new URL(l.text).hostname)) continue;
      assert.equal(url.origin + url.pathname, 'https://www.youtube.com/redirect');
      assert.equal(url.searchParams.get('q').replace(/\/$/, ''), l.text.replace(/\/$/, ''));
    }
    assert.ok(links.every((l) => /^(https?:|\/watch\?|\/hashtag\/)/.test(l.href)), 'only http(s), timestamp and hashtag links');
    await page.close();
  }, { live: true });
}
