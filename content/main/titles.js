// YouTube EasyTool — Original titles.
//
// YouTube translates titles server-side, from the account language and the
// Accept-Language header, which a page script cannot change. Instead we look
// up each video's original title and put it back:
//   - watch page: the player's own videoDetails.title (always the original)
//   - everywhere else: YouTube's public oEmbed endpoint, one lookup per video

(function () {
  'use strict';

  const ET = window[Symbol.for('easytool.main')];
  if (!ET) return;

  let enabled = false;

  // videoId → original title, or null when oEmbed has no title for it
  // (embedding disabled, private, removed). null entries are never re-fetched.
  const MAX_CACHED = 5000;
  const cache   = new Map();
  const pending = new Set(); // video IDs queued or in flight
  const waiting = new Map(); // video ID → Set of cards to update when its title arrives
  let queue = [];
  const MAX_CONCURRENT = 6;
  let active = 0;

  function store(vid, title) {
    cache.set(vid, title);
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
    if (title) scheduleSave();
  }

  // Video card elements.
  //   Home / channel grid:  ytd-rich-item-renderer
  //   Search results:       ytd-video-renderer
  //   Older sidebar:        ytd-compact-video-renderer
  //   Older channel grid:   ytd-grid-video-renderer
  //   Playlists:            ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer
  //   Lockup UI (2025+):    yt-lockup-view-model
  //   Shorts cards:         ytm-shorts-lockup-view-model(-v2), ytd-reel-item-renderer
  const CARD_TAGS = [
    'ytd-video-renderer',
    'ytd-rich-item-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-playlist-panel-video-renderer',
    'yt-lockup-view-model',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    'ytd-reel-item-renderer',
  ];
  const CARD_SELECTOR = CARD_TAGS.join(',');

  // Title elements, most specific first.
  const TITLE_SELECTOR = [
    'a#video-title',
    '#video-title',
    'a.ytLockupMetadataViewModelTitle',
    '.ytLockupMetadataViewModelTitle',
    'a.yt-lockup-metadata-view-model__title',
    '.yt-lockup-metadata-view-model__title',
    'h3.shortsLockupViewModelHostMetadataTitle',
    '[class*="shortsLockupViewModelHost"][class*="MetadataTitle"]',
    '#video-title-link',
  ].join(',');

  // Inside a title element, the node that actually holds the text.
  const TEXT_SELECTOR = '.ytAttributedStringHost, .yt-core-attributed-string, yt-formatted-string';

  // Browsers and YouTube change the spacing of a title they show, so titles
  // are compared with their spaces collapsed.
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  const ID_RE = /^[a-zA-Z0-9_-]{11}$/;

  function videoIdOf(card) {
    // Lockups tag their host with content-id-<id>. Playlist and Mix IDs are
    // longer than a video's 11 characters: those cards are named after the
    // playlist. (Links alone cannot tell: ordinary music videos in search
    // link into a Mix with list=RD…&start_radio=1.)
    const host = card.querySelector('[class*="content-id-"]');
    if (host) {
      const m = host.className.match(/(?:^|\s)content-id-([a-zA-Z0-9_-]+)(?:\s|$)/);
      if (m && !ID_RE.test(m[1])) return null; // a playlist or Mix
    }
    const a = card.querySelector('a[href*="watch?v="]') || card.querySelector('a[href*="/shorts/"]');
    if (!a) return null;
    const href = a.getAttribute('href') || '';
    let m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
    m = href.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function findTitle(card) {
    const root = card.querySelector(TITLE_SELECTOR);
    if (!root) return null;
    const inner = root.matches(TEXT_SELECTOR) ? null : root.querySelector(TEXT_SELECTOR);
    return { root: root, text: inner || root };
  }

  function applyTitle(card, title) {
    const found = findTitle(card);
    if (!found || !found.text.isConnected) return;
    // No-op when already correct; this also stops our own write from
    // re-triggering itself through the mutation observer.
    if (norm(found.text.textContent) === norm(title)) return;

    found.text.textContent = title;
    if (found.root.hasAttribute('title')) found.root.setAttribute('title', title);

    const link = card.querySelector('a#video-title-link');
    if (link && link.hasAttribute('title')) link.setAttribute('title', title);

    // Keep the accessible name in line with the visible title.
    const anchor = card.querySelector('a.ytLockupMetadataViewModelTitle, a.yt-lockup-metadata-view-model__title');
    if (anchor && anchor.hasAttribute('aria-label')) anchor.setAttribute('aria-label', title);
    const h3 = card.querySelector('h3[aria-label]');
    if (h3) h3.setAttribute('aria-label', title);
  }

  // ── Watch page ────────────────────────────────────────────────────────────

  function watchId() {
    if (location.pathname !== '/watch') return null;
    const v = new URLSearchParams(location.search).get('v');
    return v && ID_RE.test(v) ? v : null;
  }

  // The player response carries the untranslated title: no request needed,
  // and it works for videos oEmbed refuses (embedding disabled).
  function seedFromPlayer(vid) {
    const p = ET.player();
    if (!p) return;
    let details = null;
    try { details = p.getPlayerResponse() && p.getPlayerResponse().videoDetails; } catch (_) {}
    if (details && details.videoId === vid && typeof details.title === 'string' && details.title) {
      store(vid, details.title);
    }
  }

  function processWatch() {
    if (!enabled) return;
    const vid = watchId();
    if (!vid) return;
    if (!cache.get(vid)) seedFromPlayer(vid);
    if (!cache.has(vid)) { lookup(vid); return; }
    const title = cache.get(vid);
    if (!title) return;

    const el = document.querySelector('ytd-watch-metadata #title h1 yt-formatted-string') ||
               document.querySelector('ytd-watch-metadata #title h1');
    if (el && norm(el.textContent) !== norm(title)) {
      el.textContent = title;
      if (el.hasAttribute('title')) el.setAttribute('title', title);
    }

    // Tab title: keep YouTube's "(N) " notification prefix.
    const doc = document.title;
    if (/ - YouTube$/.test(doc)) {
      let prefix = (doc.match(/^\(\d+\+?\)\s/) || [''])[0];
      // A title can start with "(3) " itself: that is not a count.
      if (prefix && norm(title).startsWith(prefix) && !doc.startsWith(prefix + prefix)) prefix = '';
      const wanted = prefix + title + ' - YouTube';
      if (norm(doc) !== norm(wanted)) document.title = wanted;
    }
  }

  // ── oEmbed lookups ────────────────────────────────────────────────────────

  function applyToWaiting(vid) {
    const cards = waiting.get(vid);
    waiting.delete(vid);
    const title = cache.get(vid);
    if (!enabled || !title) return;
    // YouTube may have reused a card for another video in the meantime.
    if (cards) cards.forEach(function (c) { if (videoIdOf(c) === vid) applyTitle(c, title); });
    if (watchId() === vid) processWatch();
  }

  function lookup(vid) {
    if (cache.has(vid) || pending.has(vid)) return;
    pending.add(vid);
    queue.push(vid);
    pump();
  }

  // After "too many requests", wait before asking again: 30 s, then twice as
  // long each time, up to 10 minutes.
  const FIRST_PAUSE = 30 * 1000;
  const LONGEST_PAUSE = 10 * 60 * 1000;
  let nextPause = FIRST_PAUSE;
  let paused = false;

  function pause() {
    if (paused) return; // answers to requests sent before the pause
    paused = true;
    setTimeout(function () { paused = false; pump(); }, nextPause);
    nextPause = Math.min(nextPause * 2, LONGEST_PAUSE);
  }

  function pump() {
    while (!paused && active < MAX_CONCURRENT && queue.length) {
      const vid = queue.shift();
      active++;
      ET.fetch(
        'https://www.youtube.com/oembed?url=' +
        encodeURIComponent('https://www.youtube.com/watch?v=' + vid) + '&format=json',
        // Without cookies, so the account language cannot localize the answer.
        { credentials: 'omit' }
      )
        .then(function (r) {
          if (r.status === 429) {
            pause();
            if (enabled) queue.unshift(vid);
            return undefined;
          }
          // Server errors are transient: leave uncached so a later scan
          // retries. Other failures (401 embedding off, 404) are final.
          if (r.status >= 500) return undefined;
          if (!paused) nextPause = FIRST_PAUSE;
          return r.ok ? r.json() : null;
        })
        .then(function (d) {
          if (d === undefined) return;
          store(vid, d && typeof d.title === 'string' ? d.title : null);
        })
        .catch(function () { /* network error: retry on a later scan */ })
        .then(function () {
          active--;
          if (queue.indexOf(vid) === -1) {
            pending.delete(vid);
            applyToWaiting(vid);
          }
          pump();
        });
    }
  }

  function processCard(card) {
    if (!enabled || !card.isConnected) return;
    const vid = videoIdOf(card);
    if (!vid) return;
    if (cache.has(vid)) {
      const title = cache.get(vid);
      if (title) applyTitle(card, title);
    } else {
      if (!waiting.has(vid)) waiting.set(vid, new Set());
      waiting.get(vid).add(card);
      lookup(vid);
    }
  }

  // ── Titles kept until the tab closes ──────────────────────────────────────

  const SAVED_KEY = 'easytool-titles';
  const MAX_SAVED = 1000;
  let saveTimer = null;

  function scheduleSave() {
    if (saveTimer === null) saveTimer = setTimeout(save, 1000);
  }

  function save() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const known = Array.from(cache).filter(function (entry) { return entry[1]; });
    try { sessionStorage.setItem(SAVED_KEY, JSON.stringify(known.slice(-MAX_SAVED))); } catch (_) { /* storage disabled or full */ }
  }

  // Page scripts can write there too: take only what looks like a title.
  function loadSaved() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(SAVED_KEY)); } catch (_) {}
    if (!Array.isArray(saved)) return;
    saved.slice(-MAX_SAVED).forEach(function (entry) {
      if (!Array.isArray(entry)) return;
      const vid = entry[0], title = entry[1];
      if (typeof vid !== 'string' || !ID_RE.test(vid) || cache.has(vid)) return;
      if (typeof title === 'string' && title && title.length <= 500) cache.set(vid, title);
    });
  }

  window.addEventListener('pagehide', function () { if (saveTimer !== null) save(); });

  // ── Change tracking ───────────────────────────────────────────────────────
  //
  // YouTube recycles card elements: on scroll and navigation it keeps the
  // element and swaps its data, re-rendering the translated title in place.
  // So besides added cards we watch text and child changes inside cards,
  // collect the affected cards, and process them in one debounced pass.

  const dirty = new Set();
  let watchDirty = false;
  let flushTimer = null;
  let loaded = false;

  function scheduleFlush() {
    if (flushTimer === null) flushTimer = setTimeout(flush, 50);
  }

  function flush() {
    flushTimer = null;
    const list = Array.from(dirty);
    dirty.clear();
    list.forEach(processCard);
    if (watchDirty) {
      watchDirty = false;
      processWatch();
    }
  }

  const MARK_SELECTOR = CARD_SELECTOR + ',ytd-watch-metadata';

  // el: a card, the watch page's details block, a <title>, or null.
  function mark(el) {
    if (!el) return false;
    if (el.localName === 'title' || el.localName === 'ytd-watch-metadata') watchDirty = true;
    else dirty.add(el);
    return true;
  }

  function rescanAll() {
    setTimeout(function () {
      document.querySelectorAll(CARD_SELECTOR).forEach(function (c) { dirty.add(c); });
      watchDirty = true;
      scheduleFlush();
    }, 150);
  }

  const observer = new MutationObserver(function (mutations) {
    let any = false;
    const seen = new Set(); // one batch often changes the same element many times
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      const target = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (target && !seen.has(target)) {
        seen.add(target);
        if (mark(target.localName === 'title' ? target : target.closest(MARK_SELECTOR))) any = true;
      }

      const added = m.addedNodes;
      for (let j = 0; j < added.length; j++) {
        const node = added[j];
        if (node.nodeType !== 1) continue;
        // Whatever the node was added to is covered by the target above.
        if ((node.localName === 'title' || node.matches(MARK_SELECTOR)) && mark(node)) any = true;
        if (node.firstElementChild) {
          const nested = node.querySelectorAll(CARD_SELECTOR);
          for (let k = 0; k < nested.length; k++) { dirty.add(nested[k]); any = true; }
        }
      }
    }
    if (any) scheduleFlush();
  });

  function setEnabled(on) {
    if (on === enabled) return;
    enabled = on;
    if (on) {
      if (!loaded) { loaded = true; loadSaved(); }
      // Observe document (not body): at document_start <body> does not exist yet.
      observer.observe(document, { childList: true, subtree: true, characterData: true });
      rescanAll();
    } else {
      observer.disconnect();
      dirty.clear();
      watchDirty = false;
      queue.forEach(function (vid) { pending.delete(vid); });
      queue = [];
      waiting.clear();
    }
  }

  ET.onSettings(function (s) { setEnabled(s.originalTitles === true); });
  ET.onNavigate(function () { if (enabled) rescanAll(); });
})();
