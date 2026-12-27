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

  const dirty = new Set(); // cards that changed since the last scan
  let scanAll = false;

  // Mark the outermost card: a lockup inside a grid item marks the item,
  // so the grid closes the gap instead of leaving an empty cell.
  function outermost(card) {
    for (;;) {
      const outer = card.parentElement && card.parentElement.closest(CARDS);
      if (!outer) return card;
      card = outer;
    }
  }

  function scan() {
    timer = null;
    const cards = new Set(Array.from(scanAll ? document.querySelectorAll(CARDS) : dirty, outermost));
    scanAll = false;
    dirty.clear();
    if (!settings || !settings.hideWatched) return;
    const threshold = settings.watchedThreshold;
    cards.forEach(function (card) {
      const watched = percent(card) >= threshold;
      if (watched !== card.hasAttribute(ATTR)) card.toggleAttribute(ATTR, watched);
    });
  }

  function schedule() {
    if (timer === null) timer = setTimeout(scan, 150);
  }

  function scheduleAll() {
    scanAll = true;
    schedule();
  }

  function onMutations(mutations) {
    for (const m of mutations) {
      if (m.type === 'attributes' && !m.target.matches(PROGRESS)) continue;
      const card = m.target.closest(CARDS);
      if (card) { dirty.add(card); continue; }
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(CARDS)) dirty.add(node);
        else if (node.firstElementChild) node.querySelectorAll(CARDS).forEach((c) => dirty.add(c));
      }
    }
    if (dirty.size) schedule();
  }

  function start() {
    if (!observer) {
      // Recycled cards get a new overlay as children, or a new bar width.
      observer = new MutationObserver(onMutations);
      observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
    }
    scheduleAll();
  }

  function stop() {
    if (observer) { observer.disconnect(); observer = null; }
    clearTimeout(timer);
    timer = null;
    dirty.clear();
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
  EasyTool.onNavigate(scheduleAll);
})();
