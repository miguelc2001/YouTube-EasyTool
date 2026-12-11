// YouTube EasyTool popup. Controls are declared in TABS and rendered from it:
// adding a setting means adding one entry here and one in shared/settings.js.

const { STORAGE_KEY, SCHEMA, normalize } = EasyToolSettings;

const BASE_WIDTH = 340;  // must match html/body width in popup.css
const SAVE_DELAY = 250;  // ms; keeps slider drags under the sync write quota

const pct = (v) => v + '%';

// Row fields:
//   key       setting name (shared/settings.js)
//   type      toggle | slider | select
//   parent    a toggle this row depends on: indented, dimmed while it is off
//   offWhen   (settings) => true to dim the row for another reason
//   counts    false to leave it out of the "tweaks on" counters (children never count)
const TABS = [
  {
    id: 'feed',
    label: 'Feed',
    sections: [
      {
        title: 'Grid',
        rows: [
          { key: 'gridEnabled', type: 'toggle', label: 'Custom grid', desc: 'Home, Subscriptions and channel pages' },
          { key: 'gridColumns', type: 'slider', label: 'Videos per row', parent: 'gridEnabled', format: String },
          { key: 'responsiveGrid', type: 'toggle', label: 'Fewer on small windows', parent: 'gridEnabled' },
          { key: 'autoMetadata', type: 'toggle', label: 'Size text to the grid', parent: 'gridEnabled' },
          { key: 'metadataScale', type: 'slider', label: 'Text size', parent: 'gridEnabled', format: pct, step: 5,
            offWhen: (s) => s.autoMetadata },
        ],
      },
      {
        title: 'Hide from feeds',
        rows: [
          { key: 'hideShorts', type: 'toggle', label: 'Shorts', desc: 'Home, Subscriptions, search and Up next' },
          { key: 'hideMixes', type: 'toggle', label: 'Mixes', desc: 'Endless auto-generated playlists' },
          { key: 'hidePlayables', type: 'toggle', label: 'Playables', desc: 'Game shelves on Home' },
          { key: 'hideExploreTopics', type: 'toggle', label: 'Explore more topics', desc: 'Topic shelf on Home' },
        ],
      },
      {
        title: 'Watched videos',
        rows: [
          { key: 'hideWatched', type: 'toggle', label: 'Filter watched videos', desc: 'Feeds, channels, search and Up next' },
          { key: 'watchedMode', type: 'select', label: 'Watched videos are', parent: 'hideWatched',
            options: [['hide', 'Hidden'], ['dim', 'Faded']] },
          { key: 'watchedThreshold', type: 'slider', label: 'Watched once seen', parent: 'hideWatched', format: pct, step: 10 },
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
          { key: 'sidebarThumbnailSize', type: 'slider', label: 'Thumbnail size', format: pct, step: 5 },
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

const ROWS = TABS.flatMap((t) => t.sections.flatMap((s) => s.rows.map((r) => ({ ...r, tab: t.id }))));

let settings = normalize({});

// ── Storage ───────────────────────────────────────────────────────────────

let saveTimer = null;

function writeNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  chrome.storage.sync.set({ [STORAGE_KEY]: settings }, () => {
    if (chrome.runtime.lastError) {
      console.error('[EasyTool] Storage write failed:', chrome.runtime.lastError.message);
    }
  });
}

// Slider drags fire `input` on every step; coalesce them so we stay under
// chrome.storage.sync's per-minute write quota.
function save(immediate) {
  clearTimeout(saveTimer);
  if (immediate) writeNow();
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
    const ticks = el('div', { class: 'ticks', 'aria-hidden': 'true' },
      [el('span', { text: def.format(field.min) }), el('span', { text: def.format(field.max) })]);
    row.append(text, input, ticks);
    const update = (immediate) => {
      settings[def.key] = Number(input.value);
      paintSlider(def, input, value);
      save(immediate);
      renderCounts();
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
  const pos = ((v - input.min) / (input.max - input.min)) * 100;
  input.style.setProperty('--fill', pos + '%');
}

function build() {
  const tabs = $('tabs');
  const panels = $('panels');
  TABS.forEach((t) => {
    const tab = el('button', {
      class: 'tab', role: 'tab', id: 'tab-' + t.id, 'aria-controls': 'panel-' + t.id, type: 'button',
    }, [el('span', { text: t.label }), el('span', { class: 'tab-count', id: 'count-' + t.id, hidden: '' })]);
    tab.addEventListener('click', () => selectTab(t.id, true));
    tabs.append(tab);

    const panel = el('section', { class: 'panel', role: 'tabpanel', id: 'panel-' + t.id, 'aria-labelledby': 'tab-' + t.id });
    t.sections.forEach((s) => {
      panel.append(el('h2', { class: 'section-title', text: s.title }));
      panel.append(el('div', { class: 'group' }, s.rows.map(buildRow)));
      if (s.after) panel.append(s.after());
    });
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
  if (total === 0) {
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

    const off = (c.def.parent && !settings[c.def.parent]) || (c.def.offWhen && c.def.offWhen(settings));
    c.row.classList.toggle('off', !!off);
    c.input.disabled = !!off;
  }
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

// ── Init ──────────────────────────────────────────────────────────────────

build();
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
