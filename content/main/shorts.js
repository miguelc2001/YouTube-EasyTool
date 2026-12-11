// YouTube EasyTool — Open Shorts in the regular player.
//
// Links to a specific Short open as /watch?v=ID instead: seek bar, speed,
// quality and the rest of the normal player. The Shorts tab itself is left
// alone, so a user who goes there on purpose can still swipe through.

(function () {
  'use strict';

  const ET = window[Symbol.for('easytool.main')];
  if (!ET) return;

  const SHORT_PATH = /^\/shorts\/([a-zA-Z0-9_-]{11})(?:[/?#]|$)/;

  const watchUrl = (id) => '/watch?v=' + id;

  // A Short opened directly: a typed or shared URL, a new tab, a reload.
  // Runs at document_start, before the Shorts UI has rendered.
  function redirectDirectLoad() {
    const m = location.pathname.match(SHORT_PATH);
    if (m) location.replace(watchUrl(m[1]));
  }

  // Plain left clicks on Short links inside YouTube. Capture phase on the
  // window runs before YouTube's own link handler, which we then stop.
  // Middle and modified clicks keep the browser default: the new tab loads
  // /shorts/ID and redirectDirectLoad() handles it there.
  function onClick(e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
    const a = e.target instanceof Element && e.target.closest('a[href]');
    if (!a) return;
    let url;
    try { url = new URL(a.getAttribute('href'), location.origin); } catch (_) { return; }
    if (url.origin !== location.origin) return;
    const m = url.pathname.match(SHORT_PATH);
    if (!m) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.assign(watchUrl(m[1]));
  }

  let enabled = false;
  ET.onSettings(function (s) {
    const on = s.shortsInPlayer === true;
    if (on === enabled) return;
    enabled = on;
    if (on) {
      window.addEventListener('click', onClick, true);
      redirectDirectLoad();
    } else {
      window.removeEventListener('click', onClick, true);
    }
  });
})();
