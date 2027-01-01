// YouTube EasyTool — settings schema, shared by the popup and content scripts.
// One source of truth for defaults, limits and validation.

(function (root) {
  'use strict';

  const STORAGE_KEY = 'settings';

  // Grid column counts at this value leave the count to YouTube.
  const AUTO_COLUMNS = 1;

  // type: bool | int | enum | number-enum
  const SCHEMA = {
    // Everything acts as if switched off; the other settings keep their values.
    paused:               { type: 'bool', def: false },

    // Layout
    gridEnabled:          { type: 'bool', def: false },
    gridColumns:          { type: 'int',  def: 4,   min: AUTO_COLUMNS, max: 8 },
    gridPerPage:          { type: 'bool', def: false },
    gridColumnsSubscriptions: { type: 'int', def: 4, min: AUTO_COLUMNS, max: 8 },
    gridColumnsChannel:   { type: 'int',  def: 4,   min: AUTO_COLUMNS, max: 8 },
    responsiveGrid:       { type: 'bool', def: true },
    autoMetadata:         { type: 'bool', def: true },
    metadataScale:        { type: 'int',  def: 100, min: 60, max: 140 },
    sidebarThumbnailSize: { type: 'int',  def: 100, min: 50, max: 130 },
    removeBorderRadius:   { type: 'bool', def: false },
    hideEndScreens:       { type: 'bool', def: false },
    hideComments:         { type: 'bool', def: false },
    hideUpNext:           { type: 'bool', def: false },
    shortsInPlayer:       { type: 'bool', def: false },
    scrollVolume:         { type: 'bool', def: false },
    scrollVolumeStep:     { type: 'enum', def: '5', values: ['1', '2', '5', '10', '20'] },
    scrollVolumeHold:     { type: 'enum', def: 'none', values: ['none', 'right', 'shift', 'ctrl', 'alt'] },
    defaultSpeed:         { type: 'enum', def: 'off', values: ['off', '0.75', '1', '1.25', '1.5', '1.75', '2'] },
    defaultQuality:       { type: 'enum', def: 'auto', values: ['auto', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small'] },

    // Feed
    hideShorts:           { type: 'bool', def: false },
    hideMixes:            { type: 'bool', def: false },
    hidePlayables:        { type: 'bool', def: false },
    hideExploreTopics:    { type: 'bool', def: false },
    hideLive:             { type: 'bool', def: false },
    hideUpcoming:         { type: 'bool', def: false },
    hideMembersOnly:      { type: 'bool', def: false },
    hideWatched:          { type: 'bool', def: false },
    watchedThreshold:     { type: 'int',  def: 80,  min: 10, max: 100 },
    watchedMode:          { type: 'enum', def: 'hide', values: ['hide', 'dim'] },

    // Language
    originalTitles:       { type: 'bool', def: false },
    originalDescriptions: { type: 'bool', def: false },
    originalAudio:        { type: 'bool', def: false },
  };

  // Settings the page-world script needs. They are mirrored into the page's
  // localStorage so it can act at document_start, before storage is readable.
  const MAIN_WORLD_KEYS = ['originalTitles', 'originalDescriptions', 'originalAudio', 'defaultSpeed', 'defaultQuality', 'shortsInPlayer',
    'scrollVolume', 'scrollVolumeStep', 'scrollVolumeHold'];

  function clampInt(v, min, max, def) {
    const n = typeof v === 'number' ? v : parseInt(v, 10);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const key of Object.keys(SCHEMA)) {
      const f = SCHEMA[key];
      const v = src[key];
      switch (f.type) {
        case 'bool':
          out[key] = typeof v === 'boolean' ? v : f.def;
          break;
        case 'int':
          out[key] = v === undefined ? f.def : clampInt(v, f.min, f.max, f.def);
          break;
        case 'enum':
          out[key] = f.values.indexOf(v) !== -1 ? v : f.def;
          break;
      }
    }
    return out;
  }

  function defaults() {
    return normalize({});
  }

  function mainWorldSubset(settings) {
    const out = {};
    MAIN_WORLD_KEYS.forEach(function (k) { out[k] = settings[k]; });
    return out;
  }

  root.EasyToolSettings = Object.freeze({
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA: SCHEMA,
    AUTO_COLUMNS: AUTO_COLUMNS,
    MAIN_WORLD_KEYS: MAIN_WORLD_KEYS,
    normalize: normalize,
    defaults: defaults,
    mainWorldSubset: mainWorldSubset,
  });
})(globalThis);
