// YouTube EasyTool — Hide or dim watched videos.
// A video counts as watched when its thumbnail's red progress bar reaches
// the chosen percentage. Cards get a data attribute; CSS does the rest.

(function () {
  'use strict';

  const ATTR = 'data-easytool-watched';

  const CARDS = [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'yt-lockup-view-model',
  ].join(',');

  // The bar's filled part, in the lockup UI and in older renderers.
  const PROGRESS = [
    'yt-thumbnail-overlay-progress-bar-view-model [class*="WatchedProgressBarSegment"]',
    '[class*="ThumbnailOverlayProgressBarHostWatchedProgressBarSegment"]',
    'ytd-thumbnail-overlay-resume-playback-renderer #progress',
  ].join(',');

  // Where watched videos are filtered. History and playlists are left alone:
  // there, watched videos are the point.
  const SCOPES = [
    'ytd-browse[page-subtype="home"]',
    'ytd-browse[page-subtype="subscriptions"]',
    'ytd-browse[page-subtype="channels"]',
    'ytd-search',
    'ytd-watch-flexy #secondary',
  ];

  function css(mode) {
    const sel = SCOPES.map((s) => `${s} [${ATTR}]`).join(',\n');
    return mode === 'dim'
      ? `${sel} { opacity: 0.35; transition: opacity 0.15s ease; }
         ${SCOPES.map((s) => `${s} [${ATTR}]:hover`).join(',\n')} { opacity: 1; }`
      : `${sel} { display: none !important; }`;
  }

  let settings = null;
  let observer = null;
  let timer = null;

  function percent(card) {
    const bar = card.querySelector(PROGRESS);
    if (!bar) return 0;
    const m = (bar.style.width || '').match(/([\d.]+)%/);
    return m ? parseFloat(m[1]) : 0;
  }

  // Mark the outermost card: a lockup inside a grid item marks the item,
  // so the grid closes the gap instead of leaving an empty cell.
  function scan() {
    timer = null;
    if (!settings || !settings.hideWatched) return;
    const threshold = settings.watchedThreshold;
    document.querySelectorAll(CARDS).forEach(function (card) {
      const outer = card.parentElement && card.parentElement.closest(CARDS);
      if (outer) return; // handled through the outer card
      const watched = percent(card) >= threshold;
      if (watched !== card.hasAttribute(ATTR)) card.toggleAttribute(ATTR, watched);
    });
  }

  function schedule() {
    if (timer === null) timer = setTimeout(scan, 150);
  }

  function start() {
    if (!observer) {
      // Recycled cards get a new overlay as children: childList covers it.
      observer = new MutationObserver(schedule);
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
    schedule();
  }

  function stop() {
    if (observer) { observer.disconnect(); observer = null; }
    clearTimeout(timer);
    timer = null;
    document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.removeAttribute(ATTR));
  }

  EasyTool.onSettings(function (s) {
    settings = s;
    EasyTool.style('easytool-watched', s.hideWatched ? css(s.watchedMode) : null);
    if (s.hideWatched) {
      // A new threshold re-evaluates every card.
      document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.removeAttribute(ATTR));
      start();
    } else {
      stop();
    }
  });
  EasyTool.onNavigate(schedule);
})();
