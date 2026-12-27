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
//   ET.onVideo(fn, wanted)   fn(player, videoId) once per watch-page video, when
//                            the player is ready and no ad is playing; return
//                            false to be called again shortly. Skipped while
//                            wanted() is false. Returns rerun(), which runs fn
//                            again for the current video.

(function () {
  'use strict';

  const KEY = Symbol.for('easytool.main');
  if (window[KEY]) return;

  // The settings that reach this side (MAIN_WORLD_KEYS in shared/settings.js)
  // and their types. Anything else is dropped; a missing setting is off.
  const TYPES = {
    originalTitles: 'boolean', originalDescriptions: 'boolean', originalAudio: 'boolean',
    shortsInPlayer: 'boolean', scrollVolume: 'boolean',
    defaultSpeed: 'string', defaultQuality: 'string', scrollVolumeStep: 'string', scrollVolumeHold: 'string',
  };

  // JSON text → settings, or null if it holds none.
  function parse(json) {
    let raw = null;
    try { raw = JSON.parse(json); } catch (_) {}
    if (!raw || typeof raw !== 'object') return null;
    const out = {};
    Object.keys(TYPES).forEach(function (k) { if (typeof raw[k] === TYPES[k]) out[k] = raw[k]; });
    return out;
  }

  let settings = null;
  try { settings = parse(localStorage.getItem('easytool-settings')); } catch (_) { /* storage disabled */ }
  settings = settings || {};

  // Pre-1.2.3 builds stored only this flag, under its own key.
  if (typeof settings.originalTitles !== 'boolean') {
    try { settings.originalTitles = localStorage.getItem('easytool-original-titles') === 'true'; } catch (_) {}
  }

  const listeners = [];

  document.addEventListener('easytool-settings', function (e) {
    if (!e || typeof e.detail !== 'string') return;
    const next = parse(e.detail);
    if (!next) return;
    const previous = settings;
    settings = next;
    listeners.forEach(function (fn) {
      try { fn(settings, previous); } catch (err) { console.error('[EasyTool]', err); }
    });
  });

  const nativeFetch = window.fetch.bind(window);

  function getPlayer() {
    const p = document.getElementById('movie_player');
    return p && typeof p.getPlayerResponse === 'function' ? p : null;
  }

  // ── Once-per-video hook ───────────────────────────────────────────────────

  const videoHandlers = []; // { fn, wanted, handled: videoId | null }
  let hookedPlayer = null;
  let videoTimer = null;
  let attempts = 0;
  let attemptsFor = null;

  function checkVideo() {
    clearTimeout(videoTimer);
    const handlers = videoHandlers.filter(function (h) { return h.wanted(); });
    if (!handlers.length || location.pathname !== '/watch') return;
    const player = getPlayer();
    if (!player) { videoTimer = setTimeout(checkVideo, 500); return; }

    if (hookedPlayer !== player) {
      hookedPlayer = player;
      // The player API's own event: fires on every state change, including
      // when a new video's data has loaded.
      try { player.addEventListener('onStateChange', function () { checkVideo(); }); } catch (_) {}
    }

    let vid = null;
    try { vid = player.getVideoData().video_id || null; } catch (_) {}
    if (!vid) { videoTimer = setTimeout(checkVideo, 500); return; }
    if (vid !== attemptsFor) { attemptsFor = vid; attempts = 0; }

    // Ads play in the same player: wait for the video itself.
    if (player.classList.contains('ad-showing')) { videoTimer = setTimeout(checkVideo, 1000); return; }

    let retry = false;
    handlers.forEach(function (h) {
      if (h.handled === vid) return;
      let done = true;
      try { done = h.fn(player, vid) !== false; } catch (err) { console.error('[EasyTool]', err); }
      if (done) h.handled = vid; else retry = true;
    });
    // Give up on a video after ~20s of "not ready yet".
    if (retry && ++attempts < 40) videoTimer = setTimeout(checkVideo, 500);
  }

  document.addEventListener('yt-navigate-finish', checkVideo);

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
    player: getPlayer,
    onVideo: function (fn, wanted) {
      const h = { fn: fn, wanted: wanted, handled: null };
      videoHandlers.push(h);
      checkVideo();
      return function rerun() { h.handled = null; attempts = 0; checkVideo(); };
    },
  });
})();
