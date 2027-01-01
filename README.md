# YouTube EasyTool

A browser extension for Chrome and Firefox that undoes YouTube's most annoying defaults: translated titles, descriptions and dubbed audio, Shorts and Mixes everywhere, videos you already watched, and a grid you can't size.

## Install

> 🦊 **Firefox** — [Mozilla Add-ons](https://addons.mozilla.org/en-US/firefox/addon/youtube-easytool/)

> 🌐 **Chrome / Edge / Brave / Opera** — [Chrome Web Store](https://chromewebstore.google.com/detail/youtube-easytool/mpobhamgihljgnjoeohcfigenodfclik)

## Preview

<img src="docs/popup-tabs.png" alt="The YouTube EasyTool popup: Layout, Feed, Watch and Language tabs" width="900">

Each tab shows how many tweaks are on inside it, and the header shows the total.

## Features

### Layout
- **Custom grid**: 2 to 8 videos per row on Home, Subscriptions and channel pages, or a different count for each. **Auto** keeps YouTube's own count. Optionally fewer on small windows.
- **Text size**: titles, channel names and avatars scale with the grid, or set them from 60% to 140%.

### Feed
- **Hide Shorts, Mixes, Playables and "Explore more topics"** from Home, Subscriptions, search and Up next. Channel pages and History are left alone.
- **Hide live, upcoming and members-only videos** in the same places.
- **Watched videos**: hide or fade videos you watched past a chosen point (10–100%).

### Watch
- **Square corners** on the video player.
- **Hide end screens**: creator cards over the last seconds, and the info-card teaser.
- **Hide comments and Up next**, each on its own. Playlists and live chat stay.
- **Open Shorts in the regular player**: links to a Short play with a seek bar, speed and quality. The Shorts tab still works as usual.
- **Scroll to change volume** with the cursor over the player, by 1% to 20% per scroll. Optionally only while holding the right mouse button, Shift, Ctrl or Alt.
- **Default speed and quality** for every video. Change either during a video and your choice is kept.
- **Up next thumbnail size**, 50% to 130%. Titles and details shrink along with smaller thumbnails.

### Language
- **Original titles** everywhere: feeds, search, Up next, the watch page and the browser tab.
- **Original descriptions**, with working links, timestamps and hashtags. Links to other sites open the way YouTube opens them.
- **Original audio**: plays the video's own audio track instead of a dub.

### Settings
**Pause** in the header turns every tweak off and keeps your settings, to see whether something comes from YouTube or from EasyTool. Export your settings to a file, import them on another browser, or reset everything.

## Privacy

EasyTool runs only on www.youtube.com and needs no other permission than storing its settings. It talks to nobody but YouTube: original titles come from YouTube's public oEmbed endpoint, sent without cookies, and are kept until you close the tab. A copy of the language, playback, Shorts and volume settings is kept in YouTube's page storage, so YouTube could read it. Settings sync through your browser's own account, if you use one.

## Development

No build step: load the folder as an unpacked extension.

```sh
node tests/run.mjs              # all tests; the live ones open real YouTube
node tests/run.mjs --offline    # only tests that need no internet
node tests/run.mjs titles       # one suite
pwsh tools/package.ps1          # dist/youtube-easytool-<version>.zip for the stores
node tools/screenshot-popup.mjs # popup screenshots, every tab, dark and light
```

Tests drive headless Edge or Chrome (Node 22+, no npm packages) with the extension loaded, browsing as a logged-out visitor from Portugal: YouTube translates titles and descriptions and plays dubs for that locale, which is what the language features undo. Features a logged-out browser never sees (Playables, watched progress) are tested on mock pages. Test browser profiles are blocked from signing in and deleted after each run.

`tools/generate-icons.html` draws the toolbar icons.

## License

[MIT](LICENSE)
