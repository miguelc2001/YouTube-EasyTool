// YouTube EasyTool — Default playback speed and quality.
// Applied once per video on the regular player (never Shorts), so a speed
// or quality picked by hand during the video is kept.

(function () {
  'use strict';

  const ET = window[Symbol.for('easytool.main')];
  if (!ET) return;

  // YouTube's quality names, best first.
  const QUALITIES = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];

  const isSet = (value, none) => !!value && value !== none;

  // The best available quality that is not above the chosen one.
  function pickQuality(available, wanted) {
    const cap = QUALITIES.indexOf(wanted);
    if (cap === -1) return null;
    const ranked = available.filter((q) => QUALITIES.indexOf(q) !== -1)
      .sort((a, b) => QUALITIES.indexOf(a) - QUALITIES.indexOf(b));
    return ranked.find((q) => QUALITIES.indexOf(q) >= cap) || ranked[ranked.length - 1] || null;
  }

  function apply(player) {
    const s = ET.settings;

    if (isSet(s.defaultSpeed, 'off')) {
      const rate = Number(s.defaultSpeed);
      let rates = [];
      try { rates = player.getAvailablePlaybackRates() || []; } catch (_) {}
      if (Number.isFinite(rate) && (!rates.length || rates.indexOf(rate) !== -1) && player.getPlaybackRate() !== rate) {
        player.setPlaybackRate(rate);
      }
    }

    if (isSet(s.defaultQuality, 'auto')) {
      let levels = [];
      try { levels = player.getAvailableQualityLevels() || []; } catch (_) {}
      if (!levels.length) return false; // streams not loaded yet
      const q = pickQuality(levels, s.defaultQuality);
      if (q && player.getPlaybackQuality() !== q) {
        if (typeof player.setPlaybackQualityRange === 'function') player.setPlaybackQualityRange(q, q);
        if (typeof player.setPlaybackQuality === 'function') player.setPlaybackQuality(q);
      }
    }
    return true;
  }

  const rerun = ET.onVideo(apply, () => isSet(ET.settings.defaultSpeed, 'off') || isSet(ET.settings.defaultQuality, 'auto'));

  let last = null;
  ET.onSettings(function (s) {
    const key = s.defaultSpeed + '|' + s.defaultQuality;
    if (last !== null && key !== last) rerun(); // a new choice applies to the current video too
    last = key;
  });
})();
