// YouTube EasyTool — Feed filters: Shorts, Mixes, Playables, topic shelves,
// and the player's end screens.
// Pure CSS with narrowly scoped :has() rules. A broad universal :has() makes
// every style recalculation on YouTube's very large DOM slower.

(function () {
  'use strict';

  // Pages where feed filters apply. The history page and channel pages are
  // left alone: there the user went looking for that content on purpose.
  const SCOPES = [
    'ytd-browse[page-subtype="home"]',
    'ytd-browse[page-subtype="subscriptions"]',
    'ytd-browse[page-subtype="trending"]',
    'ytd-search',
    'ytd-watch-flexy #secondary',
  ];

  function scoped(selectors) {
    const out = [];
    SCOPES.forEach(function (scope) {
      selectors.forEach(function (sel) { out.push(scope + ' ' + sel); });
    });
    return out.join(',\n');
  }

  const SHORTS_LOCKUP = 'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer';

  const SHORTS_SELECTORS = [
    // Shelves
    'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
    'ytd-rich-shelf-renderer[is-shorts]',
    'ytd-reel-shelf-renderer',
    `grid-shelf-view-model:has(${SHORTS_LOCKUP})`,
    // Single cards
    `ytd-rich-item-renderer:has(${SHORTS_LOCKUP})`,
    'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
    'ytd-video-renderer:has(a[href^="/shorts/"])',
    'ytd-grid-video-renderer:has(a[href^="/shorts/"])',
    'yt-lockup-view-model:has(a[href^="/shorts/"])',
  ];

  // A Mix card: its content ID is a radio playlist (RD…, longer than a
  // video ID) and it opens with start_radio. Both are required: ordinary
  // music videos in search also link with start_radio, and a video ID can
  // itself start with "RD".
  const mix = (card) => `${card}:has([class*="content-id-RD"]):has(a[href*="start_radio=1"])`;
  const MIX_SELECTORS = [
    mix('ytd-rich-item-renderer'),
    mix('yt-lockup-view-model'),
    'ytd-radio-renderer',
    'ytd-compact-radio-renderer',
  ];

  const PLAYABLES_SELECTORS = [
    'ytd-rich-section-renderer:has(ytd-mini-game-card-view-model)',
    'ytd-rich-item-renderer:has(ytd-mini-game-card-view-model)',
    'ytd-rich-section-renderer:has(a[href^="/playables"])',
    'ytd-rich-item-renderer:has(a[href^="/playables"])',
  ];

  const EXPLORE_SELECTORS = [
    'ytd-rich-section-renderer:has(ytd-chips-shelf-with-video-shelf-renderer)',
  ];

  // Creator end-screen cards and the info-card teaser, in any player.
  const END_SCREENS_CSS = `
    .html5-video-player .ytp-ce-element,
    .html5-video-player .ytp-cards-teaser,
    .html5-video-player .ytp-cards-button { display: none !important; }
  `;

  const hide = (selectors) => scoped(selectors) + ' { display: none !important; }';

  const FILTERS = [
    ['hideShorts', 'easytool-hide-shorts', hide(SHORTS_SELECTORS)],
    ['hideMixes', 'easytool-hide-mixes', hide(MIX_SELECTORS)],
    ['hidePlayables', 'easytool-hide-playables', hide(PLAYABLES_SELECTORS)],
    ['hideExploreTopics', 'easytool-hide-explore', hide(EXPLORE_SELECTORS)],
    ['hideEndScreens', 'easytool-hide-end-screens', END_SCREENS_CSS],
  ];

  EasyTool.onSettings(function (s) {
    FILTERS.forEach(function ([key, id, css]) { EasyTool.style(id, s[key] ? css : null); });
  });
})();
