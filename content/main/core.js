// YouTube EasyTool — page-world core.
// Runs in the PAGE (main world) at document_start, so it can use YouTube's
// own objects (the player API). Extension APIs are unavailable here; settings
// arrive from the isolated world through localStorage and a CustomEvent.
//
// Feature modules use:
//   ET.settings              current settings (main-world subset)
//   ET.onSettings(fn)        fn(settings, previous) now and on every change
//   ET.onNavigate(fn)        fn() after each YouTube SPA navigation
//   ET.fetch(url, init)      the page's fetch, captured before anything wraps it
//   ET.player()              the watch-page player element, or null

(function () {
  'use strict';

  const KEY = Symbol.for('easytool.main');
  if (window[KEY]) return;

  let settings = {};
  try {
    settings = JSON.parse(localStorage.getItem('easytool-settings')) || {};
  } catch (_) { settings = {}; }

  // Pre-1.2.3 builds stored only this flag, under its own key.
  if (typeof settings.originalTitles !== 'boolean') {
    try { settings.originalTitles = localStorage.getItem('easytool-original-titles') === 'true'; } catch (_) {}
  }

  const listeners = [];

  document.addEventListener('easytool-settings', function (e) {
    if (!e || typeof e.detail !== 'string') return;
    let next;
    try { next = JSON.parse(e.detail); } catch (_) { return; }
    if (!next || typeof next !== 'object') return;
    const previous = settings;
    settings = next;
    listeners.forEach(function (fn) {
      try { fn(settings, previous); } catch (err) { console.error('[EasyTool]', err); }
    });
  });

  const nativeFetch = window.fetch.bind(window);

  window[KEY] = Object.freeze({
    get settings() { return settings; },
    onSettings: function (fn) {
      listeners.push(fn);
      try { fn(settings, null); } catch (err) { console.error('[EasyTool]', err); }
    },
    onNavigate: function (fn) {
      document.addEventListener('yt-navigate-finish', function () {
        try { fn(); } catch (err) { console.error('[EasyTool]', err); }
      });
    },
    fetch: nativeFetch,
    player: function () {
      const p = document.getElementById('movie_player');
      return p && typeof p.getPlayerResponse === 'function' ? p : null;
    },
  });
})();
