// YouTube EasyTool — Original audio.
//
// YouTube plays a dubbed (often AI-dubbed) audio track in the viewer's
// language when one exists. This switches to the video's original track,
// once per video, so a track the user then picks by hand is left alone.

(function () {
  'use strict';

  const ET = window[Symbol.for('easytool.main')];
  if (!ET) return;

  let enabled = false;
  let handledVideo = null;   // video ID we already acted on
  let hookedPlayer = null;   // player element we listen to
  let retryTimer = null;

  // Each track object carries an info record { name, id, isDefault, ... }
  // under a minified property name that changes between YouTube builds,
  // so find it by shape. Track IDs look like "en.4": the number is the kind
  // of track, and 4 marks the original.
  function infoOf(track) {
    if (!track || typeof track !== 'object') return null;
    for (const key of Object.keys(track)) {
      const v = track[key];
      if (v && typeof v === 'object' && typeof v.id === 'string' && /^[\w-]+\.\d+$/.test(v.id) && 'name' in v) return v;
    }
    return null;
  }

  // The original track's ID, from the stream list: suffix .4 first, then a
  // display name containing "original" (it is localized, but the word is
  // the same or close in most languages YouTube dubs into).
  function originalIdFromResponse(player) {
    let formats = [];
    try { formats = player.getPlayerResponse().streamingData.adaptiveFormats || []; } catch (_) { return null; }
    const tracks = formats.map((f) => f.audioTrack).filter(Boolean);
    const byKind = tracks.find((a) => /\.4$/.test(a.id));
    if (byKind) return byKind.id;
    const byName = tracks.find((a) => /original/i.test(a.displayName || ''));
    return byName ? byName.id : null;
  }

  function currentVideoId(player) {
    try { return player.getVideoData().video_id || null; } catch (_) { return null; }
  }

  // Returns true when done with this video (switched, already original, or
  // nothing to do); false when the player is not ready and we should retry.
  function tryOriginal(player) {
    let tracks;
    try { tracks = player.getAvailableAudioTracks(); } catch (_) { return false; }
    if (!tracks || !tracks.length) return false;
    if (tracks.length < 2) return true; // single track: nothing to choose

    const originalId = originalIdFromResponse(player);
    const target = tracks.find((t) => {
      const info = infoOf(t);
      return info && (originalId ? info.id === originalId : /\.4$/.test(info.id));
    });
    if (!target) return true; // no original marked (e.g. a music video with language tracks)

    const current = infoOf(player.getAudioTrack());
    if (current && current.id === infoOf(target).id) return true;

    try { player.setAudioTrack(target); } catch (e) { console.error('[EasyTool] setAudioTrack failed', e); }
    return true;
  }

  function check() {
    clearTimeout(retryTimer);
    if (!enabled || location.pathname !== '/watch') return;
    const player = ET.player();
    if (!player) { retryTimer = setTimeout(check, 500); return; }
    hook(player);
    const vid = currentVideoId(player);
    if (!vid || vid === handledVideo) return;
    if (tryOriginal(player)) handledVideo = vid;
    else retryTimer = setTimeout(check, 500);
  }

  // The player API's own event: fires on every state change, including when
  // a new video's data has loaded.
  function hook(player) {
    if (hookedPlayer === player) return;
    hookedPlayer = player;
    try { player.addEventListener('onStateChange', function () { check(); }); } catch (_) {}
  }

  ET.onSettings(function (s) {
    const was = enabled;
    enabled = s.originalAudio === true;
    if (enabled && !was) { handledVideo = null; check(); }
    if (!enabled) clearTimeout(retryTimer);
  });
  ET.onNavigate(check);
})();
