// YouTube EasyTool — Feed filters: Shorts, Mixes, Playables, topic shelves,
// live, upcoming and members-only videos. Also hides parts of the watch page:
// end screens, comments and Up next.
// Pure CSS with narrowly scoped :has() rules. A broad universal :has() makes
// every style recalculation on YouTube's very large DOM slower.

(function () {
  'use strict';

  // Pages where feed filters apply. The history page and channel pages are
  // left alone: there the user went looking for that content on purpose.
  const SCOPES = [
    'ytd-browse[page-subtype="home"]',
    'ytd-browse[page-subtype="subscriptions"]',
    'ytd-browse[page-subtype="trending"]',
    'ytd-search',
    'ytd-watch-flexy #secondary',
  ];

  function scoped(selectors) {
    const out = [];
    SCOPES.forEach(function (scope) {
      selectors.forEach(function (sel) { out.push(scope + ' ' + sel); });
    });
    return out.join(',\n');
  }

  const SHORTS_LOCKUP = 'ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2, ytd-reel-item-renderer';

  const SHORTS_SELECTORS = [
    // Shelves
    'ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])',
    'ytd-rich-shelf-renderer[is-shorts]',
    'ytd-reel-shelf-renderer',
    `grid-shelf-view-model:has(${SHORTS_LOCKUP})`,
    // Single cards
    `ytd-rich-item-renderer:has(${SHORTS_LOCKUP})`,
    'ytd-rich-item-renderer:has(a[href^="/shorts/"])',
    'ytd-video-renderer:has(a[href^="/shorts/"])',
    'ytd-grid-video-renderer:has(a[href^="/shorts/"])',
    'yt-lockup-view-model:has(a[href^="/shorts/"])',
  ];

  // A Mix card: its content ID is a radio playlist (RD…, longer than a
  // video ID) and it opens with start_radio. Both are required: ordinary
  // music videos in search also link with start_radio, and a video ID can
  // itself start with "RD".
  const mix = (card) => `${card}:has([class*="content-id-RD"]):has(a[href*="start_radio=1"])`;
  const MIX_SELECTORS = [
    mix('ytd-rich-item-renderer'),
    mix('yt-lockup-view-model'),
    'ytd-radio-renderer',
    'ytd-compact-radio-renderer',
  ];

  const PLAYABLES_SELECTORS = [
    'ytd-rich-section-renderer:has(ytd-mini-game-card-view-model)',
    'ytd-rich-item-renderer:has(ytd-mini-game-card-view-model)',
    'ytd-rich-section-renderer:has(a[href^="/playables"])',
    'ytd-rich-item-renderer:has(a[href^="/playables"])',
  ];

  const EXPLORE_SELECTORS = [
    'ytd-rich-section-renderer:has(ytd-chips-shelf-with-video-shelf-renderer)',
  ];

  // Video cards carrying a badge. YouTube translates badge text, so badges are
  // told apart by their shape.
  const cardsWith = (badge) => ['ytd-rich-item-renderer', 'ytd-video-renderer', 'ytd-grid-video-renderer', 'yt-lockup-view-model']
    .map((card) => `${card}:has(${badge})`);

  const LIVE_SELECTORS = cardsWith('.ytBadgeShapeThumbnailLive, .ytBadgeShapeLive, [overlay-style="LIVE"]');

  // Where a duration would be, without the spoken label every duration has.
  const UPCOMING_SELECTORS = [
    ...cardsWith('.ytThumbnailBottomOverlayViewModelBadge .ytBadgeShapeThumbnailDefault:not([aria-label])')
      .map((card) => card + ':not(:has(a[href^="/shorts/"]))'),
    ...cardsWith('[overlay-style="UPCOMING"]'),
  ];

  // Fundraisers use the same badge style, but without an icon.
  const MEMBERS_SELECTORS = cardsWith('.ytBadgeShapeCommerce .ytBadgeShapeIcon, .badge-style-type-members-only');

  // The comments below the video, and the side panel that can show them instead.
  const COMMENTS_CSS = `
    ytd-watch-flexy #comments,
    ytd-watch-flexy #comment-teaser,
    ytd-watch-flexy ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"] { display: none !important; }
  `;

  // Beside the video, or below it in narrow windows. Playlists and live chat
  // are separate elements and stay.
  const UP_NEXT_CSS = 'ytd-watch-flexy #related { display: none !important; }';

  // Creator end-screen cards and the info-card teaser, in any player.
  const END_SCREENS_CSS = `
    .html5-video-player .ytp-ce-element,
    .html5-video-player .ytp-cards-teaser,
    .html5-video-player .ytp-cards-button { display: none !important; }
  `;

  const hide = (selectors) => scoped(selectors) + ' { display: none !important; }';

  const FILTERS = [
    ['hideShorts', 'easytool-hide-shorts', hide(SHORTS_SELECTORS)],
    ['hideMixes', 'easytool-hide-mixes', hide(MIX_SELECTORS)],
    ['hidePlayables', 'easytool-hide-playables', hide(PLAYABLES_SELECTORS)],
    ['hideExploreTopics', 'easytool-hide-explore', hide(EXPLORE_SELECTORS)],
    ['hideLive', 'easytool-hide-live', hide(LIVE_SELECTORS)],
    ['hideUpcoming', 'easytool-hide-upcoming', hide(UPCOMING_SELECTORS)],
    ['hideMembersOnly', 'easytool-hide-members-only', hide(MEMBERS_SELECTORS)],
    ['hideComments', 'easytool-hide-comments', COMMENTS_CSS],
    ['hideUpNext', 'easytool-hide-up-next', UP_NEXT_CSS],
    ['hideEndScreens', 'easytool-hide-end-screens', END_SCREENS_CSS],
  ];

  EasyTool.onSettings(function (s) {
    FILTERS.forEach(function ([key, id, css]) { EasyTool.style(id, s[key] ? css : null); });
  });
})();
