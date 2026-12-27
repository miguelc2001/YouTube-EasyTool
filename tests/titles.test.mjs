import { sleep } from './lib/browser.mjs';
import { assert, fixtureServer, openWith, DUBBED_VIDEO } from './lib/util.mjs';

async function oembedTitle(id) {
  const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}&format=json`);
  return r.ok ? (await r.json()).title : null;
}

export default async function (t) {
  // ── Mock page: logic that live YouTube cannot reproduce on demand ─────────
  const server = await fixtureServer();
  const plain = await t.browser({ extension: false });

  await t.test('new cards get the original title', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => { document.getElementById('feed').innerHTML = card('AAAAAAAAAAA', 'Traduzido A'); });
    await page.waitFor(() => titles()[0] === 'Original A');
    assert.equal(await page.eval(() => document.querySelector('h3').getAttribute('aria-label')), 'Original A');
    await page.close();
  });

  await t.test('a recycled card re-translated in place is fixed again', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => { document.getElementById('feed').innerHTML = card('AAAAAAAAAAA', 'Traduzido A'); });
    await page.waitFor(() => titles()[0] === 'Original A');
    // YouTube keeps the element and swaps its data to another video.
    await page.eval(() => {
      const c = document.querySelector('#feed yt-lockup-view-model');
      c.querySelector('.ytLockupViewModelHost').className = 'ytLockupViewModelHost content-id-BBBBBBBBBBB';
      c.querySelectorAll('a').forEach((a) => a.setAttribute('href', '/watch?v=BBBBBBBBBBB'));
      c.querySelector('.ytAttributedStringHost').textContent = 'Traduzido B';
    });
    await page.waitFor(() => titles()[0] === 'Original B');
    await page.close();
  });

  await t.test('playlist and Mix cards keep their own name', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => {
      document.getElementById('feed').innerHTML =
        card('CCCCCCCCCCC', 'Mix – Artista', { list: true, contentId: 'RDCCCCCCCCCCC' }) +
        card('CCCCCCCCCCC', 'Minha playlist', { contentId: 'PLxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' }) +
        card('AAAAAAAAAAA', 'Traduzido A');
    });
    await page.waitFor(() => titles()[2] === 'Original A');
    assert.deepEqual((await page.eval(() => titles())).slice(0, 2), ['Mix – Artista', 'Minha playlist']);
    await page.close();
  });

  await t.test('a single video linking into a Mix still gets its title', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => { document.getElementById('feed').innerHTML = card('AAAAAAAAAAA', 'Traduzido A', { list: true }); });
    await page.waitFor(() => titles()[0] === 'Original A');
    await page.close();
  });

  await t.test('a refused lookup is not repeated on every change', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => { document.getElementById('feed').innerHTML = card('ZZZZZZZZZZZ', 'Sem embed'); });
    await page.waitFor(() => oembedCalls.length === 1);
    for (let i = 0; i < 5; i++) {
      await page.eval((n) => { document.querySelector('.ytAttributedStringHost').textContent = 'Sem embed ' + n; }, i);
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.equal(await page.eval(() => oembedCalls.length), 1);
    await page.close();
  });

  await t.test('settings arrive as a JSON string and toggle the feature live', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => document.dispatchEvent(new CustomEvent('easytool-settings', { detail: JSON.stringify({ originalTitles: false }) })));
    await page.eval(() => { document.getElementById('feed').innerHTML = card('AAAAAAAAAAA', 'Traduzido A'); });
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await page.eval(() => titles()))[0], 'Traduzido A');
    await page.eval(() => document.dispatchEvent(new CustomEvent('easytool-settings', { detail: JSON.stringify({ originalTitles: true }) })));
    await page.waitFor(() => titles()[0] === 'Original A');
    // Object details (what Firefox cannot read) are ignored, not crashed on.
    await page.eval(() => document.dispatchEvent(new CustomEvent('easytool-settings', { detail: { originalTitles: false } })));
    await page.close();
  });

  await t.test('titles with unusual spacing are written once', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    const originals = { DDDDDDDDDDD: ' Leading', EEEEEEEEEEE: 'Trailing ', FFFFFFFFFFF: 'No-break\u00A0', GGGGGGGGGGG: 'Two  spaces' };
    await page.eval((originals) => {
      Object.assign(ORIGINALS, originals);
      document.getElementById('feed').innerHTML = Object.keys(originals).map((id) => card(id, 'Traduzido')).join('');
      window.writes = 0;
      new MutationObserver((m) => { writes += m.length; }).observe(document.getElementById('feed'), { childList: true, subtree: true, characterData: true });
    }, originals);
    await sleep(1000);
    assert.deepEqual(await page.eval(() => titles()), Object.values(originals));
    assert.equal(await page.eval(() => writes), 4);
    await page.close();
  });

  await t.test('switching off during a lookup leaves the page alone', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => {
      window.oembedDelay = 500;
      document.getElementById('feed').innerHTML = card('AAAAAAAAAAA', 'Traduzido A');
    });
    await page.waitFor(() => oembedCalls.length === 1);
    await page.eval(() => document.dispatchEvent(new CustomEvent('easytool-settings', { detail: JSON.stringify({ originalTitles: false }) })));
    await sleep(900);
    assert.equal((await page.eval(() => titles()))[0], 'Traduzido A');
    await page.eval(() => document.dispatchEvent(new CustomEvent('easytool-settings', { detail: JSON.stringify({ originalTitles: true }) })));
    await page.waitFor(() => titles()[0] === 'Original A');
    assert.equal(await page.eval(() => oembedCalls.length), 1);
    await page.close();
  });

  await t.test('"too many requests" pauses lookups, longer each time', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    await page.eval(() => {
      window.oembedStatus = 429;
      const ids = Array.from({ length: 10 }, (_, i) => 'HHHHHHHHHH' + i);
      ids.forEach((id) => { ORIGINALS[id] = 'Original ' + id; });
      document.getElementById('feed').innerHTML = ids.map((id) => card(id, 'Traduzido')).join('');
    });
    await sleep(500);
    assert.equal(await page.eval(() => oembedCalls.length), 6, 'only the requests already sent');
    await page.eval(() => { document.getElementById('feed').insertAdjacentHTML('beforeend', card('AAAAAAAAAAA', 'Traduzido A')); });
    await sleep(500);
    assert.equal(await page.eval(() => oembedCalls.length), 6, 'new cards wait too');
    assert.deepEqual(await page.eval(() => passTime()), [30000]);
    await sleep(300);
    assert.equal(await page.eval(() => oembedCalls.length), 12);
    await page.eval(() => { window.oembedStatus = 200; });
    assert.deepEqual(await page.eval(() => passTime()), [60000]);
    await page.waitFor(() => titles().every((x) => x.startsWith('Original')));
    assert.equal(await page.eval(() => oembedCalls.length), 23, 'one more lookup for each of the 11 cards');
    assert.deepEqual(await page.eval(() => longTimers.length), 0);
    await page.close();
  });

  await t.test('a reload repeats no lookup, and a damaged copy is ignored', async () => {
    const page = await plain.newPage();
    await page.goto(server.url + '/titles.html', { settle: 100 });
    const show = () => { document.getElementById('feed').innerHTML = card('AAAAAAAAAAA', 'Traduzido A') + card('BBBBBBBBBBB', 'Traduzido B'); };
    await page.eval(show);
    await page.waitFor(() => titles()[1] === 'Original B');
    await page.reload({ settle: 100 });
    await page.eval(show);
    await page.waitFor(() => titles()[0] === 'Original A' && titles()[1] === 'Original B');
    assert.equal(await page.eval(() => oembedCalls.length), 0);

    for (const saved of ['{broken', 'null', '{"a":1}', JSON.stringify([null, ['AAAAAAAAAAA', 5], ['short', 'x'], ['BBBBBBBBBBB', 'x'.repeat(5000)], [['AAAAAAAAAAA'], 'x']])]) {
      await page.eval((saved) => sessionStorage.setItem('easytool-titles', saved), saved);
      await page.reload({ settle: 100 });
      await page.eval(show);
      await page.waitFor(() => titles()[0] === 'Original A' && titles()[1] === 'Original B');
      assert.equal(await page.eval(() => oembedCalls.length), 2);
      await sleep(1100); // let the page save its own copy first
    }
    await page.close();
  });

  const openWatch = async (mock) => {
    const page = await plain.newPage();
    const hash = encodeURIComponent(JSON.stringify({ settings: { originalTitles: true }, ...mock }));
    await page.goto(server.url + '/watch?v=AAAAAAAAAAA#' + hash, { settle: 400 });
    return page;
  };

  await t.test('the heading and tab title settle for a title with unusual spacing', async () => {
    const page = await openWatch({ title: ' Two  spaces ', tab: 'Traduzido - YouTube' });
    assert.equal(await page.eval(() => document.title), 'Two spaces - YouTube');
    assert.equal(await page.eval(() => document.querySelector('h1').textContent), ' Two  spaces ');
    await page.eval(() => {
      window.writes = 0;
      new MutationObserver((m) => { writes += m.length; }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await sleep(1000);
    assert.equal(await page.eval(() => writes), 0);
    await page.close();
  });

  await t.test('a title starting with "(3) " is not taken for a notification count', async () => {
    for (const [tab, want] of [
      ['(3) Canção - YouTube', '(3) Song - YouTube'],
      ['(5) (3) Canção - YouTube', '(5) (3) Song - YouTube'],
      ['(3) (3) Canção - YouTube', '(3) (3) Song - YouTube'],
    ]) {
      const page = await openWatch({ title: '(3) Song', tab });
      assert.equal(await page.eval(() => document.title), want);
      await page.close();
    }
  });

  server.close();

  // ── Live YouTube ──────────────────────────────────────────────────────────
  const b = await t.browser();

  await t.test('channel grid shows original titles', async () => {
    const page = await openWith(b, { originalTitles: true }, DUBBED_VIDEO.channelVideos);
    const title = await page.waitFor((id) => {
      const host = document.querySelector(`.content-id-${id}`);
      const el = host && host.querySelector('.ytLockupMetadataViewModelTitle');
      return el && el.textContent.trim();
    }, { args: [DUBBED_VIDEO.id], timeout: 20000 });
    await page.waitFor((id, want) => document.querySelector(`.content-id-${id} .ytLockupMetadataViewModelTitle`).textContent.trim() === want,
      { args: [DUBBED_VIDEO.id, DUBBED_VIDEO.title], timeout: 15000, message: `title stayed "${title}"` });
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('watch page heading, tab title and sidebar show original titles', async () => {
    const page = await openWith(b, { originalTitles: true }, `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`, { settle: 5000 });
    await page.waitFor((want) => {
      const h1 = document.querySelector('ytd-watch-metadata #title h1');
      return h1 && h1.textContent.trim() === want;
    }, { args: [DUBBED_VIDEO.title], message: 'watch heading not restored' });
    await page.waitFor((want) => document.title.endsWith(want + ' - YouTube'), { args: [DUBBED_VIDEO.title], message: 'tab title not restored' });

    const cards = await page.eval(() => [...document.querySelectorAll('ytd-watch-next-secondary-results-renderer yt-lockup-view-model')]
      .map((c) => {
        const host = c.querySelector('[class*="content-id-"]');
        const id = host && (host.className.match(/content-id-([\w-]{11})(\s|$)/) || [])[1];
        const el = c.querySelector('.ytLockupMetadataViewModelTitle');
        return id && el ? { id, title: el.textContent.trim() } : null;
      }).filter(Boolean).slice(0, 6));
    assert.ok(cards.length >= 3, 'sidebar cards found');
    let checked = 0;
    for (const c of cards) {
      const want = await oembedTitle(c.id);
      if (!want) continue;
      assert.equal(c.title, want, `sidebar card ${c.id}`);
      checked++;
    }
    assert.ok(checked >= 2, 'compared at least two sidebar titles');
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('turning the setting on applies without a reload', async () => {
    const page = await openWith(b, { originalTitles: false }, DUBBED_VIDEO.channelVideos);
    const before = await page.waitFor((id) => {
      const el = document.querySelector(`.content-id-${id} .ytLockupMetadataViewModelTitle`);
      return el && el.textContent.trim();
    }, { args: [DUBBED_VIDEO.id] });
    assert.notEqual(before, DUBBED_VIDEO.title, 'precondition: YouTube shows a translated title');
    await b.setSettings({ originalTitles: true });
    await page.waitFor((id, want) => document.querySelector(`.content-id-${id} .ytLockupMetadataViewModelTitle`).textContent.trim() === want,
      { args: [DUBBED_VIDEO.id, DUBBED_VIDEO.title] });
    await page.close();
  }, { live: true });
}
