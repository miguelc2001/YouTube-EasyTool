import { assert, openWith, fixtureServer, DUBBED_VIDEO } from './lib/util.mjs';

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
  // ── Mock signed-in Home feed (shelves a logged-out browser never gets) ────
  const server = await fixtureServer();
  const plain = await t.browser({ extension: false });
  const home = async (settings) => {
    const page = await plain.newPage();
    await page.goto(server.url + '/home.html#' + encodeURIComponent(JSON.stringify(settings)), { settle: 200 });
    const result = await page.eval(() => hidden());
    await page.close();
    return result;
  };

  await t.test('with every filter off, Home shows everything', async () => {
    assert.deepEqual(await home({}), []);
  });

  await t.test('each filter hides only its own shelf or card', async () => {
    assert.deepEqual(await home({ hideMixes: true }), ['mix']);
    assert.deepEqual(await home({ hidePlayables: true }), ['playables']);
    assert.deepEqual(await home({ hideExploreTopics: true }), ['explore']);
    assert.deepEqual(await home({ hideShorts: true }), ['shorts']);
  });

  await t.test('hide live removes streams on air, not on channel pages', async () => {
    assert.deepEqual(await home({ hideLive: true }), ['live', 'search-live']);
  });

  await t.test('hide upcoming removes scheduled videos, not ones with a duration', async () => {
    assert.deepEqual(await home({ hideUpcoming: true }), ['upcoming', 'search-upcoming']);
  });

  await t.test('hide members-only keeps fundraisers, which share the badge style', async () => {
    assert.deepEqual(await home({ hideMembersOnly: true }), ['members']);
  });

  await t.test('hide comments also covers the comments side panel, no other panel', async () => {
    assert.deepEqual(await home({ hideComments: true }), ['comments', 'comments-panel']);
  });

  await t.test('hide Up next keeps the playlist', async () => {
    assert.deepEqual(await home({ hideUpNext: true }), ['related']);
  });

  await t.test('paused, nothing is hidden and the page side gets everything off', async () => {
    const page = await plain.newPage();
    const settings = { paused: true, hideMixes: true, hideComments: true, originalTitles: true, defaultSpeed: '1.5' };
    await page.goto(server.url + '/home.html#' + encodeURIComponent(JSON.stringify(settings)), { settle: 200 });
    assert.deepEqual(await page.eval(() => hidden()), []);
    const mirrored = await page.eval(() => JSON.parse(localStorage.getItem('easytool-settings')));
    assert.equal(mirrored.originalTitles, false);
    assert.equal(mirrored.defaultSpeed, 'off');
    await page.close();
  });

  server.close();

  // ── Live YouTube ──────────────────────────────────────────────────────────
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

  await t.test('hide Mixes removes Mix cards but not music videos', async () => {
    const MIXES = 'https://www.youtube.com/results?search_query=lofi%20mix';
    const count = () => {
      const shown = (el) => el.getClientRects().length > 0;
      const mixes = [...document.querySelectorAll('yt-lockup-view-model')].filter((l) => l.querySelector('[class*="content-id-RD"]'));
      const radioVideos = [...document.querySelectorAll('ytd-video-renderer')].filter((v) => v.querySelector('a[href*="start_radio=1"]'));
      return { mixes: mixes.length, mixesShown: mixes.filter(shown).length, radioVideos: radioVideos.length, radioVideosShown: radioVideos.filter(shown).length };
    };
    let page = await openWith(b, { hideMixes: false }, MIXES, { settle: 5000 });
    const before = await page.waitFor(`(${count})().mixes > 0 && (${count})()`, { timeout: 20000, message: 'no Mix in results' });
    assert.ok(before.mixesShown > 0 && before.radioVideosShown > 0, 'precondition: Mix cards and radio-linked videos shown');
    await page.close();
    page = await openWith(b, { hideMixes: true }, MIXES, { settle: 5000 });
    const after = await page.waitFor(`(${count})().mixes > 0 && (${count})()`, { timeout: 20000 });
    assert.equal(after.mixesShown, 0);
    assert.ok(after.radioVideosShown > 0, 'music videos linking into a Mix stay');
    await page.close();
  }, { live: true });

  await t.test('hide live and members-only match real badges', async () => {
    // Channel pages are out of the filters' reach, so count what the selectors
    // would match there: the badges are the same as in feeds.
    const count = () => ({
      cards: document.querySelectorAll('yt-lockup-view-model').length,
      live: document.querySelectorAll('.ytBadgeShapeThumbnailLive').length,
      members: document.querySelectorAll('.ytBadgeShapeCommerce .ytBadgeShapeIcon').length,
      unlabelled: [...document.querySelectorAll('.ytThumbnailBottomOverlayViewModelBadge badge-shape:not([aria-label]):not(.ytBadgeShapeThumbnailLive)')]
        .filter((e) => /\d:\d\d/.test(e.textContent)).length,
    });
    const page = await openWith(b, {}, 'https://www.youtube.com/@NASASpaceflight/streams');
    const n = await page.waitFor(`(${count})().members > 0 && (${count})()`, { timeout: 20000, message: 'no members-only badge' });
    assert.ok(n.members < n.cards, 'not every card is members-only');
    assert.equal(n.unlabelled, 0, 'durations carry a label; only upcoming badges do not');
    await page.close();
  }, { live: true });

  await t.test('hide live removes live results from search', async () => {
    const LIVE = 'https://www.youtube.com/results?search_query=news+live';
    const count = () => {
      const live = [...document.querySelectorAll('ytd-video-renderer')].filter((v) => v.querySelector('.ytBadgeShapeLive'));
      const shown = (el) => el.getClientRects().length > 0;
      return { live: live.length, liveShown: live.filter(shown).length, othersShown: [...document.querySelectorAll('ytd-video-renderer')].filter((v) => shown(v) && !live.includes(v)).length };
    };
    const page = await openWith(b, { hideLive: true }, LIVE);
    const v = await page.waitFor(`(${count})().live > 0 && (${count})()`, { timeout: 20000 });
    assert.equal(v.liveShown, 0);
    assert.ok(v.othersShown > 0, 'other videos still shown');
    await page.close();
  }, { live: true });

  await t.test('focus switches hide comments and Up next on a real video', async () => {
    const page = await openWith(b, { hideComments: true, hideUpNext: true }, `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`);
    const shown = await page.waitFor(() => {
      const related = document.querySelector('ytd-watch-flexy #related');
      const comments = document.querySelector('ytd-watch-flexy #comments');
      const player = document.querySelector('#movie_player');
      return related && comments && player && [related, comments, player].map((e) => e.getClientRects().length > 0);
    });
    assert.deepEqual(shown, [false, false, true]);
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('hide end screens hides creator cards and the info-card teaser', async () => {
    const page = await openWith(b, { hideEndScreens: true }, `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`, { settle: 5000 });
    await page.waitFor(() => document.querySelector('.ytp-cards-teaser'));
    // End-screen cards only exist in the last seconds; add one as YouTube would.
    const hidden = await page.eval(() => {
      const ce = document.createElement('div');
      ce.className = 'ytp-ce-element ytp-ce-video ytp-ce-element-show';
      document.querySelector('#movie_player').append(ce);
      return [getComputedStyle(ce).display, getComputedStyle(document.querySelector('.ytp-cards-teaser')).display];
    });
    assert.deepEqual(hidden, ['none', 'none']);
    await page.close();
  }, { live: true });
}
