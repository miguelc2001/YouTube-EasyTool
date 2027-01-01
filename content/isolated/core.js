// YouTube EasyTool — isolated-world core.
// Loads settings, keeps them current, and gives feature modules a small API:
//   EasyTool.onSettings(fn)  fn(settings, previous) on load and on every change
//   EasyTool.onNavigate(fn)  fn() after each YouTube SPA navigation
//   EasyTool.style(id, css)  create/update a <style>; css === null removes it

// Shared with the other isolated-world scripts through the content-script global.
globalThis.EasyTool = (function () {
  'use strict';

  const { STORAGE_KEY, normalize, defaults, mainWorldSubset } = globalThis.EasyToolSettings;

  const settingsListeners = [];
  const navigateListeners = [];
  let current = null;

  function style(id, css) {
    let el = document.getElementById(id);
    if (css === null || css === undefined) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      // At document_start <head> may not exist yet; <html> works as a parent.
      (document.head || document.documentElement).appendChild(el);
    }
    if (el.textContent !== css) el.textContent = css;
  }

  // Page-world scripts cannot use extension APIs. Mirror what they need into
  // the page's localStorage (read synchronously at document_start next load)
  // and announce changes with an event. The detail is a JSON string: Firefox
  // does not let page scripts read objects created by a content script.
  function syncMainWorld(settings) {
    const json = JSON.stringify(mainWorldSubset(settings));
    try {
      localStorage.setItem('easytool-settings', json);
      localStorage.removeItem('easytool-original-titles'); // pre-1.2.3 key
    } catch (_) { /* storage disabled */ }
    document.dispatchEvent(new CustomEvent('easytool-settings', { detail: json }));
  }

  function apply(raw) {
    const previous = current;
    const stored = normalize(raw);
    current = stored.paused ? defaults() : stored; // defaults: every tweak off
    syncMainWorld(current);
    settingsListeners.forEach(function (fn) {
      try { fn(current, previous); } catch (e) { console.error('[EasyTool]', e); }
    });
  }

  function onSettings(fn) {
    settingsListeners.push(fn);
    if (current) {
      try { fn(current, null); } catch (e) { console.error('[EasyTool]', e); }
    }
  }

  function onNavigate(fn) {
    navigateListeners.push(fn);
  }

  chrome.storage.sync.get(STORAGE_KEY, function (result) {
    apply(result && result[STORAGE_KEY]);
  });

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area === 'sync' && changes[STORAGE_KEY]) apply(changes[STORAGE_KEY].newValue);
  });

  document.addEventListener('yt-navigate-finish', function () {
    navigateListeners.forEach(function (fn) {
      try { fn(); } catch (e) { console.error('[EasyTool]', e); }
    });
  });

  return Object.freeze({
    onSettings: onSettings,
    onNavigate: onNavigate,
    style: style,
    get settings() { return current; },
  });
})();
