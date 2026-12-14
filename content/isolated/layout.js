// YouTube EasyTool — Layout: grid columns, metadata scale, sidebar
// thumbnails and the square player. Pure CSS, applied as settings change.

(function () {
  'use strict';

  // Metadata zoom factor: auto follows column density, otherwise the slider.
  function metadataScale(s, columns) {
    if (s.autoMetadata) return Math.max(0.8, Math.min(1.25, 1 + (4 - columns) * 0.05));
    return s.metadataScale / 100;
  }

  // Grid rules for one page type. `scope` narrows them to that page.
  function gridCSS(s, columns, scope) {
    const GRID = `${scope} ytd-rich-grid-renderer`;
    const CONTENTS = `${GRID} #contents.ytd-rich-grid-renderer`;
    const pct = `calc((100% - ${(columns - 1) * 16}px) / ${columns})`;
    const template = s.responsiveGrid
      ? `repeat(auto-fit, minmax(max(180px, ${pct}), 1fr))`
      : `repeat(${columns}, minmax(0, 1fr))`;

    let css = `
      ${GRID} { width: 100% !important; max-width: 100% !important; }
      ${CONTENTS} {
        display: grid !important;
        grid-template-columns: ${template} !important;
        gap: 16px !important;
        padding: 16px !important;
        width: 100% !important;
        max-width: 100% !important;
        box-sizing: border-box !important;
      }
      ${CONTENTS} > ytd-rich-item-renderer {
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
        margin: 0 !important;
      }
      /* Shelves and section headers span the whole row */
      ${CONTENTS} > :not(ytd-rich-item-renderer) {
        grid-column: 1 / -1 !important;
        width: 100% !important;
        max-width: 100% !important;
      }
    `;

    // One zoom on the metadata block scales title, channel, avatar and
    // spacing together. (Pre-1.2.3 also scaled font sizes, applying it twice.)
    const scale = metadataScale(s, columns);
    if (Math.abs(scale - 1) > 0.001) {
      css += `
        ${CONTENTS} > ytd-rich-item-renderer .ytLockupViewModelMetadata,
        ${CONTENTS} > ytd-rich-item-renderer #details {
          zoom: ${scale.toFixed(2)};
        }
      `;
    }

    if (s.responsiveGrid) {
      [[1400, 5], [1100, 4], [850, 3], [600, 2], [450, 1]].forEach(function ([width, max]) {
        if (columns > max) {
          css += `@media (max-width: ${width}px) {
            ${CONTENTS} { grid-template-columns: repeat(${max}, minmax(0, 1fr)) !important; }
          }`;
        }
      });
    }
    return css;
  }

  function layoutCSS(s) {
    if (!s.gridPerPage) return gridCSS(s, s.gridColumns, '');
    // Home's count also covers any other page with a rich grid.
    return [
      gridCSS(s, s.gridColumns, 'ytd-browse:not([page-subtype="subscriptions"]):not([page-subtype="channels"])'),
      gridCSS(s, s.gridColumnsSubscriptions, 'ytd-browse[page-subtype="subscriptions"]'),
      gridCSS(s, s.gridColumnsChannel, 'ytd-browse[page-subtype="channels"]'),
    ].join('\n');
  }

  function thumbnailCSS(size) {
    const width = (65 * size / 100).toFixed(1);
    // Text shrinks at half the rate, so it stays readable: 75% at the smallest
    // size. Larger thumbnails leave it less room, so it never grows.
    const text = Math.min(1, 1 - (100 - size) / 200);
    return `
      ytd-watch-next-secondary-results-renderer yt-lockup-view-model a.ytLockupViewModelContentImage {
        width: ${width}% !important;
        min-width: 0 !important;
        flex-shrink: 0 !important;
      }
      ytd-watch-next-secondary-results-renderer yt-lockup-view-model .ytLockupViewModelMetadata {
        zoom: ${text.toFixed(3)};
      }
    `;
  }

  const SQUARE_PLAYER_CSS = `
    ytd-watch-flexy[rounded-player] #ytd-player.ytd-watch-flexy,
    ytd-watch-flexy[rounded-player-large] #ytd-player.ytd-watch-flexy {
      border-radius: 0 !important;
    }
  `;

  EasyTool.onSettings(function (s) {
    EasyTool.style('easytool-grid-layout', s.gridEnabled ? layoutCSS(s) : null);
    EasyTool.style('easytool-sidebar-thumbnails',
      s.sidebarThumbnailSize !== 100 ? thumbnailCSS(s.sidebarThumbnailSize) : null);
    EasyTool.style('easytool-player-border-radius', s.removeBorderRadius ? SQUARE_PLAYER_CSS : null);
  });
})();
