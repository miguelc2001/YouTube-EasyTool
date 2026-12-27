// YouTube EasyTool — Change the volume with the scroll wheel over the player.
// Optionally only while a key or the right mouse button is held. Covers the
// watch page and the miniplayer, not Shorts or feed previews: scrolling there
// moves between videos.

(function () {
  'use strict';

  const ET = window[Symbol.for('easytool.main')];
  if (!ET) return;

  const NOTCH = 120;         // wheelDelta of one wheel notch, in every browser
  const GESTURE_GAP = 400;   // ms without scrolling that ends a gesture
  const LABEL_TIME = 900;    // ms the percentage stays on screen
  const SAVE_DELAY = 250;    // ms after the last step until the volume is stored
  const REMEMBER = 30 * 24 * 60 * 60 * 1000; // as long as YouTube remembers it

  let enabled = false;

  // ── Volume ────────────────────────────────────────────────────────────────

  // The player API changes the volume but does not save it, unlike YouTube's
  // own slider. Store it the same way, so the next video or tab keeps it.
  // Once scrolling stops: storage is slow, and a trackpad sends many steps.
  let unsaved = null; // the player whose volume is not stored yet
  let saveTimer = null;

  function saveSoon(player) {
    unsaved = player;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(remember, SAVE_DELAY);
  }

  function remember() {
    if (!unsaved) return;
    const now = Date.now();
    const entry = { data: JSON.stringify({ volume: unsaved.getVolume(), muted: unsaved.isMuted() }), creation: now };
    unsaved = null;
    try {
      sessionStorage.setItem('yt-player-volume', JSON.stringify(entry));
      entry.expiration = now + REMEMBER;
      localStorage.setItem('yt-player-volume', JSON.stringify(entry));
    } catch (_) { /* storage disabled */ }
  }

  window.addEventListener('pagehide', remember);

  function changeVolume(player, by) {
    if (!Number.isFinite(by)) return;
    // Muted counts as 0: scrolling up from there starts quietly.
    const from = player.isMuted() ? 0 : player.getVolume();
    const to = Math.min(100, Math.max(0, from + by));
    if (to !== from) {
      player.setVolume(to);
      if (player.isMuted()) player.unMute();
      saveSoon(player);
    }
    showLabel(player, to);
  }

  let label = null;
  let labelTimer = null;

  function showLabel(player, volume) {
    if (!label) {
      label = document.createElement('div');
      label.id = 'easytool-volume';
      label.style.cssText = 'position:absolute;top:10%;left:50%;transform:translateX(-50%);z-index:60;'
        + 'padding:8px 16px;border-radius:18px;background:rgba(0,0,0,.6);color:#fff;'
        + 'font:500 18px/1.2 Roboto,Arial,sans-serif;pointer-events:none;';
    }
    if (label.parentNode !== player) player.append(label);
    label.textContent = volume + '%';
    label.style.display = '';
    clearTimeout(labelTimer);
    labelTimer = setTimeout(function () { label.style.display = 'none'; }, LABEL_TIME);
  }

  // ── Wheel ─────────────────────────────────────────────────────────────────

  function isHeld(e, hold) {
    switch (hold) {
      case 'right': return (e.buttons & 2) !== 0;
      case 'shift': return e.shiftKey;
      case 'ctrl': return e.ctrlKey;
      case 'alt': return e.altKey;
      default: return true;
    }
  }

  // Player menus and panels with their own scrolling keep it.
  // Checked once per gesture, because it makes the browser lay out the page.
  const checked = { target: null, time: 0, result: false };

  function overScrollable(e, player) {
    if (e.target !== checked.target || e.timeStamp - checked.time > GESTURE_GAP) {
      checked.target = e.target;
      checked.result = isScrollable(e.target, player);
    }
    checked.time = e.timeStamp;
    return checked.result;
  }

  function isScrollable(target, player) {
    for (let n = target; n instanceof Element && n !== player; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) return true;
    }
    return false;
  }

  let pending = 0; // scrolled distance not yet worth a step
  let lastWheel = 0;

  function onWheel(e) {
    const hold = ET.settings.scrollVolumeHold;
    // Ctrl + wheel (and trackpad pinch) zooms the page, unless it was chosen.
    if (!isHeld(e, hold) || (e.ctrlKey && hold !== 'ctrl')) return;
    // Shift turns the wheel sideways in most browsers.
    const delta = e.wheelDeltaY || (e.shiftKey ? e.wheelDeltaX : 0);
    const player = ET.player();
    if (!delta || !player || overScrollable(e, player)) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    scrolledWhileHeld = true;

    // Trackpads and smooth wheels send many small events: add them up, so a
    // step is always one notch worth of scrolling.
    if (e.timeStamp - lastWheel > GESTURE_GAP || pending * delta < 0) pending = 0;
    lastWheel = e.timeStamp;
    pending += delta;
    const notches = Math.trunc(pending / NOTCH);
    if (!notches) return;
    pending -= notches * NOTCH;
    changeVolume(player, notches * Number(ET.settings.scrollVolumeStep));
  }

  // A wheel listener that can cancel scrolling slows scrolling down wherever
  // it is attached, so it goes on the player only, once the cursor is there.
  let bound = null;

  function bind(player) {
    // The player element has its own addEventListener, for API events only.
    const { addEventListener, removeEventListener } = EventTarget.prototype;
    const options = { capture: true, passive: false };
    if (bound) removeEventListener.call(bound, 'wheel', onWheel, options);
    bound = player;
    if (bound) addEventListener.call(bound, 'wheel', onWheel, options);
  }

  function onMouseOver(e) {
    const player = e.target instanceof Element && e.target.closest('#movie_player');
    if (player && player !== bound) bind(player);
  }

  // ── Right button: no context menu after scrolling with it ─────────────────

  let scrolledWhileHeld = false;
  let heldMenu = null; // a context menu event held back until the button is released
  let replaying = false;

  function onMouseDown() {
    scrolledWhileHeld = false;
    heldMenu = null;
  }

  function onContextMenu(e) {
    if (replaying || ET.settings.scrollVolumeHold !== 'right') return;
    // macOS and Linux open the menu on press, before any scrolling. Hold it
    // back, and open it on release if the wheel was not used.
    const early = (e.buttons & 2) !== 0 && bound && bound.contains(e.target);
    if (!early && !scrolledWhileHeld) return;
    if (early) heldMenu = e;
    scrolledWhileHeld = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function onMouseUp(e) {
    if (e.button !== 2 || !heldMenu) return;
    const menu = heldMenu;
    heldMenu = null;
    if (scrolledWhileHeld) return;
    replaying = true;
    menu.target.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, composed: true, view: window, button: 2,
      clientX: menu.clientX, clientY: menu.clientY, screenX: menu.screenX, screenY: menu.screenY,
    }));
    replaying = false;
  }

  // ── On and off ────────────────────────────────────────────────────────────

  const LISTENERS = [['mouseover', onMouseOver], ['mousedown', onMouseDown], ['mouseup', onMouseUp], ['contextmenu', onContextMenu]];

  ET.onSettings(function (s) {
    const on = s.scrollVolume === true;
    if (on === enabled) return;
    enabled = on;
    LISTENERS.forEach(function ([type, fn]) {
      if (on) window.addEventListener(type, fn, true);
      else window.removeEventListener(type, fn, true);
    });
    if (!on) bind(null);
  });
})();
