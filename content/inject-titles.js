// YouTube EasyTool — Page-context inject script
// Runs in the PAGE (main world) context via a <script src> tag injected by
// content.js. Must NOT use any chrome.* APIs — those are unavailable here.

(function () {
  'use strict';

  // ── State ─────────────────────────────────────────────────────────────────

  // Read the persisted setting immediately so the fetch/XHR patches below are
  // active before YouTube fires its first API call (document_start timing).
  let originalTitlesEnabled = false;
  try { originalTitlesEnabled = localStorage.getItem('easytool-original-titles') === 'true'; } catch (_) {}

  // YouTube internal API paths whose JSON bodies contain the hl (language) field
  const YT_API_RE = /\/youtubei\/v1\/(browse|search|next|player|guide|reel\/reel_watch_sequence)/;

  // ── Helpers ───────────────────────────────────────────────────────────────

  // Strip the `hl` key from a YouTube API JSON request body.
  // Checks both the top-level object and context.client (where it often lives).
  function stripHlFromBody(bodyText) {
    try {
      const obj = JSON.parse(bodyText);
      let modified = false;

      if (typeof obj.hl === 'string') {
        delete obj.hl;
        modified = true;
      }

      if (obj && obj.context && obj.context.client) {
        const client = obj.context.client;
        if (typeof client.hl === 'string')              { delete client.hl;              modified = true; }
        if (typeof client.acceptLanguage === 'string')  { delete client.acceptLanguage;  modified = true; }
        if (typeof client.browserLanguage === 'string') { delete client.browserLanguage; modified = true; }
      }

      return modified ? JSON.stringify(obj) : bodyText;
    } catch (_) {
      // Not JSON or parse error — leave body untouched
      return bodyText;
    }
  }

  // Validate the URL belongs to youtube.com before checking the path pattern.
  function isYtApiUrl(url) {
    try {
      const u = new URL(typeof url === 'string' ? url : String(url));
      if (!u.hostname.endsWith('.youtube.com') && u.hostname !== 'youtube.com') return false;
      return YT_API_RE.test(u.pathname);
    } catch (_) {
      return false;
    }
  }

  // Strip `hl` from the URL query string (YouTube search passes it there too).
  function stripHlFromUrl(urlStr) {
    try {
      const u = new URL(urlStr);
      if (!u.searchParams.has('hl')) return urlStr;
      u.searchParams.delete('hl');
      return u.toString();
    } catch (_) {
      return urlStr;
    }
  }

  // ── Patch fetch ───────────────────────────────────────────────────────────

  const _nativeFetch = window.fetch;

  window.fetch = function (input, init) {
    if (originalTitlesEnabled) {
      const rawUrl = typeof input === 'string' ? input : (input && input.url) || '';
      if (isYtApiUrl(rawUrl)) {
        // Strip hl from URL query params
        const cleanUrl = stripHlFromUrl(rawUrl);
        if (cleanUrl !== rawUrl) {
          input = cleanUrl;
        }
        // Strip hl from request body
        if (init && typeof init.body === 'string') {
          const newBody = stripHlFromBody(init.body);
          if (newBody !== init.body) {
            init = Object.assign({}, init, { body: newBody });
          }
        }
      }
    }
    return _nativeFetch.apply(this, arguments.length > 1 ? [input, init] : [input]);
  };

  // ── Patch XHR ─────────────────────────────────────────────────────────────

  const _nativeOpen = XMLHttpRequest.prototype.open;
  const _nativeSend = XMLHttpRequest.prototype.send;

  // Use WeakMap to store the cleaned URL per XHR instance without polluting the object
  const xhrUrlMap = new WeakMap();

  XMLHttpRequest.prototype.open = function (method, url) {
    const cleanUrl = (originalTitlesEnabled && isYtApiUrl(url)) ? stripHlFromUrl(url) : url;
    xhrUrlMap.set(this, cleanUrl);
    return _nativeOpen.call(this, method, cleanUrl, ...Array.prototype.slice.call(arguments, 2));
  };

  XMLHttpRequest.prototype.send = function (body) {
    if (originalTitlesEnabled && typeof body === 'string') {
      const url = xhrUrlMap.get(this);
      if (url && isYtApiUrl(url)) {
        const newBody = stripHlFromBody(body);
        if (newBody !== body) {
          return _nativeSend.call(this, newBody);
        }
      }
    }
    return _nativeSend.apply(this, arguments);
  };

  // ── oEmbed-based title fix ─────────────────────────────────────────────────
  //
  // YouTube translates titles server-side using the HTTP Accept-Language header
  // and the account language, which JavaScript cannot override. As a fallback,
  // we query YouTube's public oEmbed endpoint for each video, which returns the
  // canonical original-language title, and replace the displayed text.
  //
  // Uses _nativeFetch so these calls bypass our own hl-stripping patch.

  // videoId → original title, or null when oEmbed has no title for it
  // (embedding disabled, private, removed). null entries are never re-fetched.
  const _oemCache   = new Map();
  const _oemPending = new Set(); // video IDs queued or in flight
  const _oemQueue   = [];
  const OEM_MAX_CONCURRENT = 6;
  let _oemActive = 0;

  // All video container element types used by YouTube's UI.
  //   Home page grid:      ytd-rich-item-renderer
  //   Search results:      ytd-video-renderer
  //   Sidebar / Up Next:   ytd-compact-video-renderer
  //   Channel grid:        ytd-grid-video-renderer
  //   Playlist view:       ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer
  //   New card UI:         yt-lockup-view-model
  //   Shorts cards:        ytm-shorts-lockup-view-model(-v2), ytd-reel-item-renderer
  const VIDEO_CONTAINER_TAGS = [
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

  const VIDEO_CONTAINER_SELECTOR = VIDEO_CONTAINER_TAGS.join(',');

  // Containers whose links legitimately carry a list= parameter. Anywhere else,
  // a list= link means the card is a playlist or Mix, whose title is the
  // playlist's name and must not be replaced with its first video's title.
  const PLAYLIST_ITEM_TAGS = ['ytd-playlist-video-renderer', 'ytd-playlist-panel-video-renderer'];

  // Title elements, most specific first. YouTube has shipped both BEM-style and
  // camelCase class names for the lockup UI, so both are listed.
  const TITLE_SELECTORS = [
    'a#video-title',
    '#video-title',
    'a.ytLockupMetadataViewModelTitle',
    '.ytLockupMetadataViewModelTitle',
    'a.yt-lockup-metadata-view-model__title',
    '.yt-lockup-metadata-view-model__title',
    '[class*="shortsLockupViewModelHost"][class*="MetadataTitle"]',
    '#video-title-link',
  ];
  const TITLE_SELECTOR = TITLE_SELECTORS.join(',');

  // Inside a title element, the node that actually holds the text.
  const TITLE_TEXT_SELECTOR = '.ytAttributedStringHost, .yt-core-attributed-string, yt-formatted-string';

  function _extractVideoId(container) {
    const a = container.querySelector('a[href*="watch?v="]') ||
              container.querySelector('a[href*="/shorts/"]');
    if (!a) return null;
    const href = a.href || '';
    if (/[?&]list=/.test(href) && PLAYLIST_ITEM_TAGS.indexOf(container.localName) === -1) return null;
    let m = href.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
    m = href.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  // Returns { root, text }: the title element and the node holding its text.
  function _findTitle(container) {
    const root = container.querySelector(TITLE_SELECTOR);
    if (!root) return null;
    const inner = root.matches(TITLE_TEXT_SELECTOR) ? null : root.querySelector(TITLE_TEXT_SELECTOR);
    return { root: root, text: inner || root };
  }

  function _applyTitle(container, title) {
    const found = _findTitle(container);
    if (!found || !found.text.isConnected) return;

    // No-op when already correct. This also stops our own write from
    // re-triggering itself through the mutation observer.
    const current = (found.text.textContent || '').trim();
    if (current === title) return;

    found.text.textContent = title;
    // Hover tooltip on the title element
    if (found.root.hasAttribute('title')) found.root.setAttribute('title', title);

    const link = container.querySelector('a#video-title-link');
    if (link && link.hasAttribute('title')) link.setAttribute('title', title);

    // Keep the accessible name in line with the visible (untranslated) title.
    const titleAnchor = container.querySelector('a.ytLockupMetadataViewModelTitle, a.yt-lockup-metadata-view-model__title');
    if (titleAnchor && titleAnchor.hasAttribute('aria-label')) titleAnchor.setAttribute('aria-label', title);
    const h3 = container.querySelector('h3[aria-label]');
    if (h3) h3.setAttribute('aria-label', title);
  }

  // ── Watch page title ──────────────────────────────────────────────────────


  function _currentWatchId() {
    if (location.pathname !== '/watch') return null;
    const v = new URLSearchParams(location.search).get('v');
    return v && /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
  }

  function _processWatchTitle() {
    if (!originalTitlesEnabled) return;
    const vid = _currentWatchId();
    if (!vid) return;
    if (!_oemCache.has(vid)) { _fetchOembed(vid); return; }
    const title = _oemCache.get(vid);
    if (!title) return;

    const el = document.querySelector('ytd-watch-metadata #title h1 yt-formatted-string') ||
               document.querySelector('ytd-watch-metadata #title h1');
    if (el && (el.textContent || '').trim() !== title) {
      el.textContent = title;
      if (el.hasAttribute('title')) el.setAttribute('title', title);
    }

    // Browser tab title: keep YouTube's "(N) " notification prefix if present.
    const doc = document.title;
    if (/ - YouTube$/.test(doc)) {
      const prefix = (doc.match(/^\(\d+\+?\)\s/) || [''])[0];
      const wanted = prefix + title + ' - YouTube';
      if (doc !== wanted) document.title = wanted;
    }
  }

  // ── oEmbed fetch queue ────────────────────────────────────────────────────

  function _applyEverywhere(videoId) {
    const title = _oemCache.get(videoId);
    if (!title) return;
    document.querySelectorAll(VIDEO_CONTAINER_SELECTOR).forEach(function (c) {
      if (_extractVideoId(c) === videoId) _applyTitle(c, title);
    });
    if (_currentWatchId() === videoId) _processWatchTitle();
  }

  function _fetchOembed(videoId) {
    if (_oemCache.has(videoId) || _oemPending.has(videoId)) return;
    _oemPending.add(videoId);
    _oemQueue.push(videoId);
    _pumpOembed();
  }

  function _pumpOembed() {
    while (_oemActive < OEM_MAX_CONCURRENT && _oemQueue.length) {
      const videoId = _oemQueue.shift();
      _oemActive++;
      _nativeFetch(
        'https://www.youtube.com/oembed?url=' +
        encodeURIComponent('https://www.youtube.com/watch?v=' + videoId) +
        '&format=json',
        // Without cookies, so the response is never localized to the account.
        { credentials: 'omit' }
      )
        .then(function (r) {
          // Rate limiting and server errors are transient: leave uncached so a
          // later scan retries. Other failures (401 embedding disabled, 404) are final.
          if (r.status === 429 || r.status >= 500) return undefined;
          return r.ok ? r.json() : null;
        })
        .then(function (d) {
          if (d === undefined) return;
          _oemCache.set(videoId, d && typeof d.title === 'string' ? d.title : null);
        })
        .catch(function () { /* network error: retry on a later scan */ })
        .then(function () {
          _oemPending.delete(videoId);
          _oemActive--;
          _applyEverywhere(videoId);
          _pumpOembed();
        });
    }
  }

  function _processContainer(container) {
    if (!originalTitlesEnabled || !container.isConnected) return;
    const vid = _extractVideoId(container);
    if (!vid) return;
    if (_oemCache.has(vid)) {
      const title = _oemCache.get(vid);
      if (title) _applyTitle(container, title);
    } else {
      _fetchOembed(vid);
    }
  }

  // ── Change tracking ───────────────────────────────────────────────────────
  //
  // YouTube recycles card elements: on scroll and SPA navigation it often
  // keeps the same container and swaps its data, re-rendering the (translated)
  // title in place. No container is added, so watching only added nodes misses
  // these. We therefore also watch text and child changes inside containers,
  // collect the affected containers, and process them in one debounced pass.

  const _dirty = new Set();
  let _watchDirty = false;
  let _flushTimer = null;

  function _scheduleFlush() {
    if (_flushTimer === null) _flushTimer = setTimeout(_flush, 50);
  }

  function _flush() {
    _flushTimer = null;
    const list = Array.from(_dirty);
    _dirty.clear();
    list.forEach(_processContainer);
    if (_watchDirty) {
      _watchDirty = false;
      _processWatchTitle();
    }
  }

  function _markFrom(el) {
    const c = el.closest(VIDEO_CONTAINER_SELECTOR);
    if (c) { _dirty.add(c); return true; }
    if (el.localName === 'title' || el.closest('ytd-watch-metadata')) { _watchDirty = true; return true; }
    return false;
  }

  // Scan everything currently in the DOM.
  function _rescanAll() {
    setTimeout(function () {
      document.querySelectorAll(VIDEO_CONTAINER_SELECTOR).forEach(function (c) { _dirty.add(c); });
      _watchDirty = true;
      _scheduleFlush();
    }, 150);
  }

  let _rendererObs = null;

  function _startRendererObs() {
    if (!_rendererObs) {
      _rendererObs = new MutationObserver(function (mutations) {
        if (!originalTitlesEnabled) return;
        let any = false;
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          const target = m.target.nodeType === 1 ? m.target : m.target.parentElement;
          if (target && _markFrom(target)) any = true;

          const added = m.addedNodes;
          for (let j = 0; j < added.length; j++) {
            const node = added[j];
            if (node.nodeType !== 1) continue;
            if (_markFrom(node)) any = true;
            if (node.firstElementChild) {
              const nested = node.querySelectorAll(VIDEO_CONTAINER_SELECTOR);
              for (let k = 0; k < nested.length; k++) { _dirty.add(nested[k]); any = true; }
            }
          }
        }
        if (any) _scheduleFlush();
      });
      // Observe document (not body) so this works at document_start before body exists
      _rendererObs.observe(document, { childList: true, subtree: true, characterData: true });
    }
    // Always rescan existing containers: needed on SPA navigation where the
    // observer may already be running but new content has been swapped in.
    _rescanAll();
  }

  function _stopRendererObs() {
    if (_rendererObs) {
      _rendererObs.disconnect();
      _rendererObs = null;
    }
    _dirty.clear();
    _watchDirty = false;
  }

  // ── Settings listener ─────────────────────────────────────────────────────

  // content.js communicates via CustomEvent to toggle interception on/off.
  // Validates that the detail is a plain object with a boolean originalTitles field.
  document.addEventListener('easytool-settings', function (e) {
    if (!e || !e.detail || typeof e.detail !== 'object') return;
    if (typeof e.detail.originalTitles !== 'boolean') return;
    originalTitlesEnabled = e.detail.originalTitles;
    if (originalTitlesEnabled) {
      _startRendererObs();
    } else {
      _stopRendererObs();
    }
  });

  // Start the renderer observer immediately if the setting is already active
  // (persisted from the previous page load via localStorage).
  if (originalTitlesEnabled) {
    _startRendererObs();
  }

})();
