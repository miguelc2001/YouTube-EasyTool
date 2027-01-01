// YouTube EasyTool popup. Controls are declared in TABS and rendered from it:
// adding a setting means adding one entry here and one in shared/settings.js.

const { STORAGE_KEY, SCHEMA, AUTO_COLUMNS, normalize } = EasyToolSettings;

const BASE_WIDTH = 340;  // must match html/body width in popup.css
const SAVE_DELAY = 250;  // ms; keeps slider drags under the sync write quota

const pct = (v) => v + '%';
const perRow = (v) => (v === AUTO_COLUMNS ? 'Auto' : String(v));

// Every column count in use is left to YouTube.
const allAuto = (s) => (s.gridPerPage ? [s.gridColumns, s.gridColumnsSubscriptions, s.gridColumnsChannel] : [s.gridColumns])
  .every((n) => n === AUTO_COLUMNS);

// Row fields:
//   key       setting name (shared/settings.js)
//   type      toggle | slider | select
//   parent    a toggle this row depends on: indented, dimmed while it is off
//   offWhen   (settings) => true to dim the row for another reason
//   counts    false to leave it out of the "tweaks on" counters (children never count)
const TABS = [
  {
    id: 'layout',
    label: 'Layout',
    sections: [
      {
        title: 'Grid',
        rows: [
          { key: 'gridEnabled', type: 'toggle', label: 'Custom grid', desc: 'Home, Subscriptions and channel pages' },
          { key: 'gridColumns', type: 'slider', label: 'Videos per row', parent: 'gridEnabled', format: perRow,
            labelWhen: (s) => (s.gridPerPage ? 'Home' : 'Videos per row') },
          { key: 'gridPerPage', type: 'toggle', label: 'Different count per page', parent: 'gridEnabled' },
          { key: 'gridColumnsSubscriptions', type: 'slider', label: 'Subscriptions', parent: 'gridEnabled', format: perRow,
            hiddenWhen: (s) => !s.gridPerPage },
          { key: 'gridColumnsChannel', type: 'slider', label: 'Channels', parent: 'gridEnabled', format: perRow,
            hiddenWhen: (s) => !s.gridPerPage },
          { key: 'responsiveGrid', type: 'toggle', label: 'Fewer on small windows', parent: 'gridEnabled',
            offWhen: allAuto },
          { key: 'autoMetadata', type: 'toggle', label: 'Size text to the grid', parent: 'gridEnabled' },
          { key: 'metadataScale', type: 'slider', label: 'Text size', parent: 'gridEnabled', format: pct, step: 5,
            offWhen: (s) => s.autoMetadata },
        ],
      },
    ],
  },
  {
    id: 'feed',
    label: 'Feed',
    sections: [
      {
        title: 'Hide from feeds',
        rows: [
          { key: 'hideShorts', type: 'toggle', label: 'Shorts', desc: 'Home, Subscriptions, search and Up next' },
          { key: 'hideMixes', type: 'toggle', label: 'Mixes', desc: 'Endless auto-generated playlists' },
          { key: 'hidePlayables', type: 'toggle', label: 'Playables', desc: 'Game shelves on Home' },
          { key: 'hideExploreTopics', type: 'toggle', label: 'Explore more topics', desc: 'Topic shelf on Home' },
          { key: 'hideLive', type: 'toggle', label: 'Live streams', desc: 'Videos that are live right now' },
          { key: 'hideUpcoming', type: 'toggle', label: 'Upcoming videos', desc: 'Scheduled streams and premieres' },
          { key: 'hideMembersOnly', type: 'toggle', label: 'Members-only videos', desc: 'Videos that need a paid membership' },
        ],
      },
      {
        title: 'Watched videos',
        rows: [
          { key: 'hideWatched', type: 'toggle', label: 'Filter watched videos', desc: 'Feeds, channels, search and Up next' },
          { key: 'watchedMode', type: 'select', label: 'Watched videos are', parent: 'hideWatched',
            options: [['hide', 'Hidden'], ['dim', 'Faded']] },
          { key: 'watchedThreshold', type: 'slider', label: 'Counts as watched at', parent: 'hideWatched', format: pct, step: 10 },
        ],
      },
    ],
  },
  {
    id: 'watch',
    label: 'Watch',
    sections: [
      {
        title: 'Player',
        rows: [
          { key: 'removeBorderRadius', type: 'toggle', label: 'Square corners', desc: 'No rounding on the video player' },
          { key: 'hideEndScreens', type: 'toggle', label: 'Hide end screens', desc: 'Creator cards over the last seconds' },
          { key: 'shortsInPlayer', type: 'toggle', label: 'Open Shorts here', desc: 'Short links play in this player, with a seek bar' },
        ],
      },
      {
        title: 'Focus',
        rows: [
          { key: 'hideComments', type: 'toggle', label: 'Hide comments', desc: 'Below the video' },
          { key: 'hideUpNext', type: 'toggle', label: 'Hide Up next', desc: 'Suggested videos. Playlists and live chat stay' },
        ],
      },
      {
        title: 'Volume',
        rows: [
          { key: 'scrollVolume', type: 'toggle', label: 'Scroll to change volume', desc: 'With the cursor over the player' },
          { key: 'scrollVolumeStep', type: 'select', label: 'Change per scroll', parent: 'scrollVolume',
            options: [['1', '1%'], ['2', '2%'], ['5', '5%'], ['10', '10%'], ['20', '20%']] },
          { key: 'scrollVolumeHold', type: 'select', label: 'Only while holding', parent: 'scrollVolume',
            options: [['none', 'Nothing'], ['right', 'Right mouse button'], ['shift', 'Shift'], ['ctrl', 'Ctrl'], ['alt', 'Alt']] },
        ],
      },
      {
        title: 'Every video starts with',
        rows: [
          { key: 'defaultSpeed', type: 'select', label: 'Speed',
            options: [['off', 'YouTube default'], ['0.75', '0.75×'], ['1', 'Normal'], ['1.25', '1.25×'], ['1.5', '1.5×'], ['1.75', '1.75×'], ['2', '2×']] },
          { key: 'defaultQuality', type: 'select', label: 'Quality', desc: 'Best available up to this',
            options: [['auto', 'YouTube default'], ['hd2160', '2160p 4K'], ['hd1440', '1440p'], ['hd1080', '1080p'], ['hd720', '720p'], ['large', '480p'], ['medium', '360p'], ['small', '240p']] },
        ],
      },
      {
        title: 'Up next',
        rows: [
          { key: 'sidebarThumbnailSize', type: 'slider', label: 'Thumbnail and text size', format: pct, step: 5,
            offWhen: (s) => s.hideUpNext },
        ],
      },
    ],
  },
  {
    id: 'language',
    label: 'Language',
    sections: [
      {
        title: 'Keep the original language',
        rows: [
          { key: 'originalTitles', type: 'toggle', label: 'Titles', desc: 'Undo YouTube\'s translated titles' },
          { key: 'originalDescriptions', type: 'toggle', label: 'Descriptions', desc: 'Show the description as the creator wrote it' },
          { key: 'originalAudio', type: 'toggle', label: 'Audio', desc: 'Play the original track, not a dub' },
        ],
      },
    ],
  },
];

TABS.push({
  id: 'settings',
  label: 'Settings',
  icon: true,
  sections: [
    {
      title: 'Back up and restore',
      rows: [
        { type: 'action', id: 'export', label: 'Export settings', desc: 'Save them to a file', button: 'Export', onClick: exportSettings },
        { type: 'action', id: 'import', label: 'Import settings', desc: 'Load a file you exported', button: 'Import', onClick: startImport },
      ],
    },
    {
      title: 'Start over',
      rows: [
        { type: 'action', id: 'reset', label: 'Reset everything', desc: 'Turn every tweak off', button: 'Reset', tone: 'danger', onClick: resetSettings },
      ],
    },
    {
      title: 'About',
      rows: [
        { type: 'action', id: 'issues', label: 'Something not working?', desc: 'YouTube changes often. Tell us what broke.', button: 'Report',
          onClick: () => window.open('https://github.com/miguelc2001/YouTube-EasyTool/issues', '_blank', 'noopener') },
      ],
    },
  ],
  note: true,
});

const ROWS = TABS.flatMap((t) => t.sections.flatMap((s) => s.rows.filter((r) => r.key).map((r) => ({ ...r, tab: t.id }))));

let settings = normalize({});

// ── Storage ───────────────────────────────────────────────────────────────

let saveTimer = null;

// done(ok) runs once the browser has stored the settings, or refused to.
function writeNow(done) {
  clearTimeout(saveTimer);
  saveTimer = null;
  chrome.storage.sync.set({ [STORAGE_KEY]: settings }, () => {
    if (chrome.runtime.lastError) {
      console.error('[EasyTool] Storage write failed:', chrome.runtime.lastError.message);
    }
    if (done) done(!chrome.runtime.lastError);
  });
}

// Slider drags fire `input` on every step; coalesce them so we stay under
// chrome.storage.sync's per-minute write quota.
function save(immediate, done) {
  clearTimeout(saveTimer);
  if (immediate) writeNow(done);
  else saveTimer = setTimeout(writeNow, SAVE_DELAY);
}

// The popup can close mid-drag: flush anything pending.
window.addEventListener('pagehide', () => { if (saveTimer !== null) writeNow(); });

// ── Building the UI ───────────────────────────────────────────────────────

const $ = (id) => document.getElementById(id);
const controls = new Map(); // key -> { row, input, value, def }

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  children.forEach((c) => c && node.append(c));
  return node;
}

function buildRow(def) {
  if (def.type === 'action') {
    const button = el('button', { class: 'button' + (def.tone ? ' ' + def.tone : ''), type: 'button', id: 'action-' + def.id, text: def.button });
    button.addEventListener('click', () => def.onClick(button));
    return el('div', { class: 'row' }, [
      el('div', { class: 'row-text' }, [el('span', { class: 'row-label', text: def.label }), el('span', { class: 'row-desc', text: def.desc })]),
      button,
    ]);
  }
  const id = 'ctl-' + def.key;
  const field = SCHEMA[def.key];
  const label = el('label', { class: 'row-label', for: id, text: def.label });
  const text = el('div', { class: 'row-text' }, [label]);
  const row = el('div', { class: 'row' + (def.parent ? ' child' : '') });
  let input, value = null;

  if (def.type === 'toggle') {
    if (def.desc) text.append(el('span', { class: 'row-desc', text: def.desc }));
    input = el('input', { type: 'checkbox', id, role: 'switch' });
    row.append(text, el('span', { class: 'switch' }, [input, el('span', { class: 'switch-track' })]));
    input.addEventListener('change', () => {
      settings[def.key] = input.checked;
      save(true);
      render();
    });
  } else if (def.type === 'slider') {
    row.classList.add('slider-row');
    value = el('span', { class: 'value' });
    text.append(value);
    input = el('input', { type: 'range', id, min: field.min, max: field.max, step: def.step || 1 });
    row.append(text, input);
    const update = (immediate) => {
      settings[def.key] = Number(input.value);
      save(immediate);
      render();
    };
    input.addEventListener('input', () => update(false));
    input.addEventListener('change', () => update(true));
  } else if (def.type === 'select') {
    if (def.desc) text.append(el('span', { class: 'row-desc', text: def.desc }));
    input = el('select', { id });
    def.options.forEach(([v, name]) => input.append(el('option', { value: String(v), text: name })));
    row.append(text, input);
    input.addEventListener('change', () => {
      const raw = input.value;
      settings[def.key] = typeof field.def === 'number' ? Number(raw) : raw;
      save(true);
      render();
    });
  }

  controls.set(def.key, { row, input, value, def });
  return row;
}

function paintSlider(def, input, value) {
  const v = Number(input.value);
  value.textContent = def.format(v);
  input.setAttribute('aria-valuetext', def.format(v));
  const pos = ((v - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', pos + '%');
}

function gearIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1c.5.4 1.1.7 1.7 1l.3 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z');
  path.setAttribute('transform', 'translate(-1 0)');
  svg.append(path);
  return svg;
}

function build() {
  const tabs = $('tabs');
  const panels = $('panels');
  TABS.forEach((t) => {
    const tab = el('button', {
      class: 'tab' + (t.icon ? ' tab-icon' : ''), role: 'tab', id: 'tab-' + t.id, 'aria-controls': 'panel-' + t.id, type: 'button',
    }, [t.icon ? gearIcon() : el('span', { text: t.label }), el('span', { class: 'tab-count', id: 'count-' + t.id, hidden: '' })]);
    if (t.icon) { tab.setAttribute('aria-label', t.label); tab.title = t.label; }
    tab.addEventListener('click', () => selectTab(t.id, true));
    tabs.append(tab);

    const panel = el('section', { class: 'panel', role: 'tabpanel', id: 'panel-' + t.id, 'aria-labelledby': 'tab-' + t.id });
    t.sections.forEach((s) => {
      panel.append(el('h2', { class: 'section-title', text: s.title }));
      panel.append(el('div', { class: 'group' }, s.rows.map(buildRow)));
    });
    if (t.note) panel.append(el('p', { class: 'note', id: 'note', role: 'status' }));
    panels.append(panel);
  });

  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  tabs.addEventListener('keydown', (e) => {
    const i = TABS.findIndex((t) => t.id === currentTab);
    let next = null;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    selectTab(TABS[next].id, true);
    $('tab-' + TABS[next].id).focus();
  });
}

let currentTab = TABS[0].id;

function selectTab(id, remember) {
  if (!TABS.some((t) => t.id === id)) id = TABS[0].id;
  currentTab = id;
  TABS.forEach((t) => {
    const on = t.id === id;
    const tab = $('tab-' + t.id);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $('panel-' + t.id).hidden = !on;
  });
  if (remember) try { localStorage.setItem('easytool-tab', id); } catch (_) {}
}

// ── Rendering ─────────────────────────────────────────────────────────────

function isActive(def) {
  if (def.parent || def.counts === false) return false;
  return settings[def.key] !== SCHEMA[def.key].def;
}

function renderCounts() {
  let total = 0;
  TABS.forEach((t) => {
    const n = ROWS.filter((r) => r.tab === t.id && isActive(r)).length;
    total += n;
    const badge = $('count-' + t.id);
    badge.textContent = String(n);
    badge.hidden = n === 0;
    $('tab-' + t.id).setAttribute('aria-label', n ? `${t.label}, ${n} on` : t.label);
  });
  const status = $('status');
  status.textContent = '';
  if (settings.paused) {
    status.textContent = 'Paused. Reload YouTube';
  } else if (total === 0) {
    status.textContent = 'YouTube as it comes';
  } else {
    status.append(el('strong', { text: String(total) }), ` ${total === 1 ? 'tweak' : 'tweaks'} on`);
  }
}

function render() {
  for (const [key, c] of controls) {
    const v = settings[key];
    if (c.def.type === 'toggle') c.input.checked = v;
    else if (c.def.type === 'slider') { c.input.value = v; paintSlider(c.def, c.input, c.value); }
    else if (c.def.type === 'select') c.input.value = String(v);

    if (c.def.labelWhen) c.row.querySelector('.row-label').textContent = c.def.labelWhen(settings);
    c.row.hidden = !!(c.def.hiddenWhen && c.def.hiddenWhen(settings));
    const off = (c.def.parent && !settings[c.def.parent]) || (c.def.offWhen && c.def.offWhen(settings));
    c.row.classList.toggle('off', !!off);
    c.input.disabled = !!off;
  }
  document.body.classList.toggle('paused', settings.paused);
  $('pause').textContent = settings.paused ? 'Resume' : 'Pause';
  renderCounts();
}

// ── Sizing ────────────────────────────────────────────────────────────────

// Large screens get a proportionally larger popup. screen.width is already
// in CSS pixels; multiplying by devicePixelRatio would double-count.
function fitPopup() {
  const w = window.screen.width;
  const scale = w >= 3840 ? 1.33 : w >= 2560 ? 1.15 : 1;
  // Zoom the body, never the root: a zoomed root does not report its scaled
  // size to the browser, so the popup window would crop the bottom.
  document.body.style.zoom = String(scale);
  document.documentElement.style.width = Math.ceil(BASE_WIDTH * scale) + 'px';
}

// Opened as a full page (options page or a tab) rather than the toolbar popup.
function isPopup() {
  if (new URLSearchParams(location.search).get('view') === 'popup') return true;
  try {
    return chrome.extension.getViews({ type: 'popup' }).includes(window);
  } catch (_) {
    return true;
  }
}

// ── Settings tab actions ──────────────────────────────────────────────────

function note(text, tone) {
  const n = $('note');
  n.textContent = text;
  if (tone) n.dataset.tone = tone; else delete n.dataset.tone;
}

function saveWithNote(text) {
  save(true, (ok) => (ok ? note(text) : note('Could not save. Try again in a minute.', 'error')));
}

function exportSettings() {
  const { paused, ...tweaks } = settings; // a backup holds the tweaks, not the pause
  const data = {
    app: 'youtube-easytool',
    version: chrome.runtime.getManifest().version,
    exported: new Date().toISOString(),
    settings: tweaks,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = el('a', { href: url, download: 'youtube-easytool-settings.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  note('Settings file downloaded.');
}

const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: '' });
document.body.append(fileInput);

// Firefox closes the toolbar popup when a file picker opens, taking the
// page with it. There, import from the options page (a normal tab).
function startImport() {
  const firefox = navigator.userAgent.includes('Firefox');
  if (firefox && isPopup()) {
    try { localStorage.setItem('easytool-tab', 'settings'); } catch (_) {}
    chrome.runtime.openOptionsPage();
    window.close();
    return;
  }
  fileInput.value = '';
  fileInput.click();
}

const NOT_A_SETTINGS_FILE = 'This is not an EasyTool settings file. Choose the .json file you exported.';

fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  if (file.size > 100000) { note(NOT_A_SETTINGS_FILE, 'error'); return; }
  let data;
  try { data = JSON.parse(await file.text()); } catch (_) { note(NOT_A_SETTINGS_FILE, 'error'); return; }
  const raw = data && typeof data === 'object' && data.settings && typeof data.settings === 'object' ? data.settings : data;
  if (!raw || typeof raw !== 'object' || !Object.keys(raw).some((k) => Object.hasOwn(SCHEMA, k))) {
    note(NOT_A_SETTINGS_FILE, 'error');
    return;
  }
  // Unknown keys are dropped and every value is validated.
  settings = normalize(raw);
  render();
  saveWithNote('Settings imported.');
});

let resetArmed = null;
function resetSettings(button) {
  if (!resetArmed) {
    button.textContent = 'Confirm reset';
    resetArmed = setTimeout(() => { resetArmed = null; button.textContent = 'Reset'; }, 4000);
    return;
  }
  clearTimeout(resetArmed);
  resetArmed = null;
  button.textContent = 'Reset';
  settings = normalize({});
  render();
  saveWithNote('Every tweak is off.');
}

// ── Init ──────────────────────────────────────────────────────────────────

build();
$('pause').addEventListener('click', () => {
  settings.paused = !settings.paused;
  save(true);
  render();
});
$('version').textContent = 'v' + chrome.runtime.getManifest().version;

let savedTab = null;
try { savedTab = localStorage.getItem('easytool-tab'); } catch (_) {}
selectTab(new URLSearchParams(location.search).get('tab') || savedTab || TABS[0].id, false);

if (isPopup()) {
  fitPopup();
} else {
  document.documentElement.classList.add('in-tab');
  document.body.classList.add('in-tab');
}

chrome.storage.sync.get(STORAGE_KEY, (result) => {
  if (chrome.runtime.lastError) {
    console.error('[EasyTool] Storage read failed:', chrome.runtime.lastError.message);
  }
  settings = normalize(result && result[STORAGE_KEY]);
  render();
  // Transitions start after the stored state is painted, so switches do not
  // visibly slide into place on open.
  requestAnimationFrame(() => document.body.classList.add('ready'));
});

// Another window (popup and options page open together) changed settings.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !changes[STORAGE_KEY] || saveTimer !== null) return;
  settings = normalize(changes[STORAGE_KEY].newValue);
  render();
});
