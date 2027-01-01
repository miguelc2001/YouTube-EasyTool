// Store images: slides that pair a headline with the real popup rendered by the
// extension, plus Chrome's promo tiles.
//   node tools/store-screenshots.mjs [outDir]      (default dist/store)
// Chrome: <outDir>/*.png, 1280x800. Firefox: <outDir>/firefox/*.png, 2400x1800 (4:3 at 2x).

import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { Browser } from '../tests/lib/browser.mjs';

const outDir = resolve(process.argv[2] || 'dist/store');
const shots = join(outDir, '.popups');
mkdirSync(shots, { recursive: true });

// Popups, with a believable set of choices switched on.
const settings = {
  gridEnabled: true, gridColumns: 5, gridPerPage: true, gridColumnsSubscriptions: 4, gridColumnsChannel: 6,
  hideShorts: true, hideMixes: true, hideMembersOnly: true, hideWatched: true, watchedMode: 'dim',
  originalTitles: true, originalDescriptions: true, originalAudio: true,
  defaultSpeed: '1.25', defaultQuality: 'hd1080', removeBorderRadius: true, hideEndScreens: true,
};
const b = await Browser.launch({ profile: 'store-screenshots', width: 1280, height: 800 });
try {
  await b.setSettings(settings);
  const page = await b.extensionPage('popup/popup.html?view=popup');
  await page.setViewport(340, 600, 3); // sharp at Firefox's 2x slides
  for (const scheme of ['dark', 'light']) {
    await page.conn.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    for (const tab of ['layout', 'feed', 'watch', 'language', 'settings']) {
      await page.eval((id) => document.getElementById('tab-' + id).click(), tab);
      await page.eval(() => document.activeElement && document.activeElement.blur());
      const height = await page.eval(() => Math.ceil(document.body.getBoundingClientRect().height));
      // Browsers show at most 600px of a popup: the top of the tab, and its end
      // for what only shows after scrolling.
      await page.setViewport(340, height, 3);
      const shown = Math.min(height, 600);
      await page.screenshot(join(shots, `${tab}-${scheme}.png`), { x: 0, y: 0, width: 340, height: shown });
      await page.screenshot(join(shots, `${tab}-${scheme}-end.png`), { x: 0, y: height - shown, width: 340, height: shown });
    }
  }
  await page.close?.();

  const icon = 'data:image/png;base64,' + readFileSync(resolve('icons/icon128.png')).toString('base64');
  const img = (name) => 'data:image/png;base64,' + readFileSync(join(shots, name + '.png')).toString('base64');
  const popup = (name, extra = '') => `<img class="popup ${extra}" src="${img(name)}" alt="">`;

  const slides = [
    {
      file: '1-original-language.png',
      title: 'YouTube in its original language',
      text: 'Undo the automatic translations: original titles, descriptions and audio, instead of machine translations and AI dubs.',
      art: `
        <div class="swap">
          <div class="chip-label">Title</div>
          <div class="was">Como cozinhar o arroz perfeito</div>
          <div class="now">How to Cook Perfect Rice</div>
          <div class="chip-label">Audio</div>
          <div class="was">Português (dobragem automática)</div>
          <div class="now">English (original)</div>
        </div>`,
      popups: popup('language-dark'),
    },
    {
      file: '2-clean-feeds.png',
      title: 'Feeds with only what you came for',
      text: 'Hide Shorts, Mixes, live, upcoming and members-only videos, and more. Hide or fade videos you have already watched.',
      art: `<div class="chips"><span>Shorts</span><span>Mixes</span><span>Playables</span><span>Live</span><span>Upcoming</span><span>Members-only</span><span>Watched</span></div>`,
      popups: popup('feed-dark'),
    },
    {
      file: '3-your-grid.png',
      title: 'As many videos per row as you like',
      text: 'From 2 to 8 per row, with a different count for Home, Subscriptions and channel pages. Text scales to match.',
      art: `<div class="grid">${'<i></i>'.repeat(12)}</div>`,
      popups: popup('layout-dark'),
    },
    {
      file: '4-every-video.png',
      title: 'Every video starts the way you like it',
      text: 'Your speed and quality from the first second. Shorts in the regular player with a seek bar, and no end-screen cards.',
      art: `<div class="chips big"><span>1.25×</span><span>1080p</span></div>`,
      popups: popup('watch-dark-end'),
    },
    {
      file: '5-light-and-backup.png',
      title: 'Light or dark, and easy to move',
      text: 'The popup follows your system theme. Export your settings to a file and import them in any browser.',
      art: '',
      popups: popup('feed-light', 'back') + popup('settings-dark', 'front'),
    },
  ];

  const css = `
    * { box-sizing: border-box; margin: 0; }
    html, body { width: 100vw; height: 100vh; overflow: hidden; }
    body {
      background: #18181c; color: #ececef;
      font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
      display: grid; grid-template-columns: 560px 1fr; align-items: center;
      padding: 0 80px 0 96px; position: relative;
    }
    body::before {
      content: ""; position: absolute; right: -160px; top: 50%; width: 760px; height: 760px;
      transform: translateY(-50%); border-radius: 50%;
      background: radial-gradient(closest-side, rgba(255,59,59,.18), rgba(255,59,59,0));
    }
    .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 40px; font-size: 20px; font-weight: 600; color: #9b9ba4; }
    .brand img { width: 40px; height: 40px; }
    h1 { text-wrap: balance; font-size: 50px; line-height: 1.08; font-weight: 700; letter-spacing: -.02em; max-width: 520px; }
    p { margin-top: 22px; font-size: 21px; line-height: 1.5; color: #9b9ba4; max-width: 500px; }
    .stage { position: relative; display: flex; justify-content: center; align-items: center; height: 100vh; }
    .popup {
      width: 408px; border-radius: 14px; position: relative;
      box-shadow: 0 30px 80px rgba(0,0,0,.55), 0 0 0 1px rgba(255,255,255,.08);
    }
    .popup.back { position: absolute; transform: translate(-70px, -40px) rotate(-4deg); width: 330px; }
    .popup.front { transform: translate(130px, 40px); width: 360px; }
    .swap { margin-top: 36px; display: grid; gap: 8px; max-width: 470px; }
    .chip-label { font-size: 14px; color: #9b9ba4; margin-top: 10px; }
    .was, .now { font-size: 19px; padding: 12px 16px; border-radius: 10px; background: #212126; }
    .was { color: #6f6f78; text-decoration: line-through; text-decoration-color: #ff3b3b; }
    .now { border: 1px solid #ff3b3b; }
    .chips { margin-top: 36px; display: flex; flex-wrap: wrap; gap: 10px; max-width: 480px; }
    .chips span { font-size: 18px; padding: 9px 16px; border-radius: 999px; background: #212126; border: 1px solid #2f2f36; }
    .chips.big span { font-size: 26px; font-weight: 600; padding: 12px 22px; color: #fff; background: #ff3b3b; border: 0; }
    .grid { margin-top: 40px; display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; max-width: 470px; }
    .grid i { aspect-ratio: 16/9; border-radius: 6px; background: #2f2f36; }
    .grid i:nth-child(3n+1) { background: #3a2a2d; }
    /* 4:3: a little less room on the right */
    body.ff { padding: 0 64px 0 80px; grid-template-columns: 540px 1fr; }
    body.ff .popup.back { transform: translate(-80px, -50px) rotate(-4deg); }
    body.ff .popup.front { transform: translate(90px, 50px); }
  `;

  const formats = [
    { dir: outDir, w: 1280, h: 800, dpr: 1, cls: '' },
    { dir: join(outDir, 'firefox'), w: 1200, h: 900, dpr: 2, cls: 'ff' },
  ];
  for (const f of formats) for (const s of slides) {
    mkdirSync(f.dir, { recursive: true });
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body class="${f.cls}">
      <div>
        <div class="brand"><img src="${icon}" alt="">YouTube EasyTool</div>
        <h1>${s.title}</h1>
        <p>${s.text}</p>
        ${s.art}
      </div>
      <div class="stage">${s.popups}</div>
    </body></html>`;
    const tmp = join(shots, 'slide.html');
    writeFileSync(tmp, html);
    const p = await b.newPage();
    await p.setViewport(f.w, f.h, f.dpr);
    await p.goto('file:///' + tmp.replace(/\\/g, '/'), { settle: 400 });
    await p.screenshot(join(f.dir, s.file), { x: 0, y: 0, width: f.w, height: f.h });
    console.log(join(f.dir, s.file));
  }

  // Small promo tile, 440x280: icon, name and one line, readable at a glance.
  const tile = `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; }
    html, body { width: 440px; height: 280px; overflow: hidden; }
    body {
      background: #18181c; color: #ececef; position: relative;
      font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
      padding: 0 34px; display: flex; flex-direction: column; justify-content: center;
    }
    body::before {
      content: ""; position: absolute; right: -120px; top: -90px; width: 380px; height: 380px; border-radius: 50%;
      background: radial-gradient(closest-side, rgba(255,59,59,.28), rgba(255,59,59,0));
    }
    img { width: 64px; height: 64px; position: relative; }
    h1 { margin-top: 18px; font-size: 36px; line-height: 1.05; font-weight: 700; letter-spacing: -.02em; position: relative; }
    p { margin-top: 10px; font-size: 17px; line-height: 1.35; color: #a6a6af; max-width: 340px; position: relative; }
    b { color: #ff3b3b; font-weight: 600; }
  </style></head><body>
    <img src="${icon}" alt="">
    <h1>YouTube EasyTool</h1>
    <p>YouTube in its original language.<br><b>No Shorts. No dubs. Your grid.</b></p>
  </body></html>`;
  const tmp = join(shots, 'tile.html');
  writeFileSync(tmp, tile);
  const tp = await b.newPage();
  await tp.setViewport(440, 280, 1);
  await tp.goto('file:///' + tmp.replace(/\\/g, '/'), { settle: 400 });
  await tp.screenshot(join(outDir, 'promo-small-440x280.png'), { x: 0, y: 0, width: 440, height: 280 });
  console.log(join(outDir, 'promo-small-440x280.png'));

  // Marquee promo tile, 1400x560: the name on the left, three popup tabs fanned out on the right,
  // running off the bottom edge.
  const marquee = `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; }
    html, body { width: 1400px; height: 560px; overflow: hidden; }
    body {
      background: #18181c; color: #ececef; position: relative;
      font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
    }
    body::before {
      content: ""; position: absolute; right: 60px; top: -260px; width: 900px; height: 900px; border-radius: 50%;
      background: radial-gradient(closest-side, rgba(255,59,59,.22), rgba(255,59,59,0));
    }
    .text { position: absolute; left: 96px; top: 50%; transform: translateY(-50%); width: 560px; }
    .text img { width: 80px; height: 80px; }
    h1 { margin-top: 24px; font-size: 60px; line-height: 1.02; font-weight: 700; letter-spacing: -.02em; }
    p { margin-top: 18px; font-size: 24px; line-height: 1.4; color: #a6a6af; }
    .popup {
      position: absolute; width: 330px; border-radius: 14px;
      box-shadow: 0 30px 80px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.08);
    }
    .p1 { left: 660px; top: 130px; transform: rotate(-6deg); }
    .p2 { left: 855px; top: 60px; z-index: 2; }
    .p3 { left: 1050px; top: 130px; transform: rotate(6deg); }
  </style></head><body>
    <div class="text">
      <img src="${icon}" alt="">
      <h1>YouTube EasyTool</h1>
      <p>Original titles, audio and descriptions.<br>No Shorts, no dubs, and a grid you choose.</p>
    </div>
    <img class="popup p1" src="${img('layout-dark')}" alt="">
    <img class="popup p2" src="${img('feed-dark')}" alt="">
    <img class="popup p3" src="${img('watch-dark')}" alt="">
  </body></html>`;
  const mtmp = join(shots, 'marquee.html');
  writeFileSync(mtmp, marquee);
  const mp = await b.newPage();
  await mp.setViewport(1400, 560, 1);
  await mp.goto('file:///' + mtmp.replace(/\\/g, '/'), { settle: 400 });
  await mp.screenshot(join(outDir, 'promo-marquee-1400x560.png'), { x: 0, y: 0, width: 1400, height: 560 });
  console.log(join(outDir, 'promo-marquee-1400x560.png'));
} finally {
  await b.close();
  rmSync(shots, { recursive: true, force: true });
}
