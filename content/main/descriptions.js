// YouTube EasyTool — Original descriptions.
//
// The watch page shows a translated description; the player's own
// videoDetails.shortDescription is the original. We rebuild it as plain
// text with working links, timestamps and hashtags, inside YouTube's own
// description element so expand/collapse keeps working.

(function () {
  'use strict';

  const ET = window[Symbol.for('easytool.main')];
  if (!ET) return;

  let enabled = false;
  let observed = null;   // ytd-watch-metadata element under observation
  let flushTimer = null;
  let findTimer = null;
  let retryTimer = null;
  let retries = 0;       // for the video in retriesFor
  let retriesFor = null;

  const observer = new MutationObserver(schedule);

  function schedule() {
    if (flushTimer === null) flushTimer = setTimeout(apply, 60);
  }

  function watchId() {
    if (location.pathname !== '/watch') return null;
    return new URLSearchParams(location.search).get('v');
  }

  // The original description, only once the player has loaded this video.
  function originalFor(vid) {
    const p = ET.player();
    if (!p) return null;
    let d = null;
    try { d = p.getPlayerResponse().videoDetails; } catch (_) { return null; }
    if (!d || d.videoId !== vid || typeof d.shortDescription !== 'string') return null;
    return d.shortDescription;
  }

  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  // ── Text → nodes ──────────────────────────────────────────────────────────

  const TOKEN = /(https?:\/\/[^\s<>"]+)|(?:^|(?<=\s))((?:\d{1,2}:)?\d{1,2}:\d{2})(?=\s|$|[.,;)])|(?:^|(?<=\s))(#[\p{L}\p{N}_]+)/gu;

  function seconds(stamp) {
    return stamp.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
  }

  function link(text, href) {
    const a = document.createElement('a');
    a.className = 'ytAttributedStringLink ytAttributedStringLinkCallToActionColor';
    a.textContent = text;
    a.href = href;
    return a;
  }

  function build(text, vid) {
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of text.matchAll(TOKEN)) {
      if (m.index > last) frag.append(text.slice(last, m.index));
      const [whole, url, stamp, tag] = m;
      if (url) {
        // Trailing punctuation belongs to the sentence, not the link.
        const clean = url.replace(/[.,;:!?)\]]+$/, '');
        const a = link(clean, clean);
        a.target = '_blank';
        a.rel = 'noopener noreferrer nofollow';
        frag.append(a);
        if (clean.length < url.length) frag.append(url.slice(clean.length));
      } else if (stamp) {
        const t = seconds(stamp);
        const a = link(stamp, `/watch?v=${vid}&t=${t}s`);
        a.addEventListener('click', function (e) {
          const p = ET.player();
          if (!p || typeof p.seekTo !== 'function') return;
          e.preventDefault();
          e.stopPropagation();
          p.seekTo(t, true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        frag.append(a);
      } else if (tag) {
        frag.append(link(tag, '/hashtag/' + encodeURIComponent(tag.slice(1).toLowerCase())));
      } else {
        frag.append(whole);
      }
      last = m.index + whole.length;
    }
    if (last < text.length) frag.append(text.slice(last));
    return frag;
  }

  // ── Applying ──────────────────────────────────────────────────────────────

  // Text holders YouTube renders the description into: the collapsed
  // snippet (a short excerpt) and the expanded view (the full text).
  const SNIPPET = '#description-inline-expander #snippet-text yt-attributed-string > span';
  const EXPANDED = '#description-inline-expander #expanded yt-attributed-string > span';

  const written = new WeakMap(); // host -> text we put there

  // The snippet is an excerpt YouTube sized to a few lines, with its own
  // "…more" button flowing after it. Keep about the same length, cut at a
  // word, so that button stays in place.
  function excerpt(text, length) {
    const target = Math.max(length, 80);
    if (text.length <= target) return text;
    const cut = text.lastIndexOf(' ', target);
    return text.slice(0, cut > target * 0.6 ? cut : target);
  }

  function fill(host, text, vid) {
    if (!host) return;
    const shown = norm(host.textContent || '');
    if (!shown) return; // not rendered yet (e.g. expanded view before expanding)
    if (shown === norm(text)) return; // already original
    host.textContent = '';
    host.append(build(text, vid));
    host.setAttribute('data-easytool-desc', vid);
    written.set(host, text);
  }

  // The player has not loaded this video yet. Give up after about 20 s, not
  // counting ads: they play in the same player.
  function retry(vid) {
    clearTimeout(retryTimer);
    if (vid !== retriesFor) { retriesFor = vid; retries = 0; }
    const p = ET.player();
    if (!p || !p.classList.contains('ad-showing')) retries++;
    if (retries <= 50) retryTimer = setTimeout(schedule, 400);
  }

  function apply() {
    flushTimer = null;
    if (!enabled || !observed) return;
    const vid = watchId();
    if (!vid) return;
    const original = originalFor(vid);
    if (original === null) { retry(vid); return; }
    if (!original.trim()) return; // no description at all

    const snippet = observed.querySelector(SNIPPET);
    if (snippet) {
      // Reuse the excerpt we cut for this video; re-measuring our own text
      // would let it drift.
      const ours = snippet.getAttribute('data-easytool-desc') === vid ? written.get(snippet) : undefined;
      fill(snippet, ours !== undefined ? ours : excerpt(original, (snippet.textContent || '').length), vid);
    }
    fill(observed.querySelector(EXPANDED), original, vid);
  }

  // ytd-watch-metadata is created once and reused across navigations.
  function attach() {
    clearTimeout(findTimer);
    if (!enabled) return;
    const meta = document.querySelector('ytd-watch-metadata');
    if (!meta) {
      if (location.pathname === '/watch') findTimer = setTimeout(attach, 500);
      return;
    }
    if (observed !== meta) {
      observer.disconnect();
      observed = meta;
      observer.observe(meta, { childList: true, subtree: true, characterData: true });
    }
    schedule();
  }

  ET.onSettings(function (s) {
    enabled = s.originalDescriptions === true;
    if (enabled) attach();
    else { observer.disconnect(); observed = null; clearTimeout(findTimer); clearTimeout(retryTimer); }
  });
  ET.onNavigate(function () { retriesFor = null; attach(); });
})();
