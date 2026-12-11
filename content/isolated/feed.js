// YouTube EasyTool — Feed filters: hide Shorts (more filters build on this).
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

  const SHORTS_CSS = scoped(SHORTS_SELECTORS) + ' { display: none !important; }';

  EasyTool.onSettings(function (s) {
    EasyTool.style('easytool-hide-shorts', s.hideShorts ? SHORTS_CSS : null);
  });
})();
