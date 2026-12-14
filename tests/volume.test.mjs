import { sleep } from './lib/browser.mjs';
import { assert, openWith, DUBBED_VIDEO } from './lib/util.mjs';

const WATCH = `https://www.youtube.com/watch?v=${DUBBED_VIDEO.id}`;
const SHIFT = 8, CTRL = 2;

const volume = (page) => page.eval(() => {
  const p = document.getElementById('movie_player');
  return p.isMuted() ? 'muted' : p.getVolume();
});

// Opens the video with the volume at 50 and the cursor over the player.
async function open(b, settings) {
  const page = await openWith(b, settings, WATCH, { settle: 3000 });
  const at = await page.waitFor(() => {
    const p = document.getElementById('movie_player');
    if (!p || !p.setVolume || !document.querySelector('#movie_player video')) return null;
    p.unMute();
    p.setVolume(50);
    const r = p.getBoundingClientRect();
    return p.getVolume() === 50 && r.width > 0 && { x: r.x + r.width / 2, y: r.y + r.height / 3 };
  }, { timeout: 30000, message: 'player not ready' });
  const mouse = (type, more = {}) => page.conn.send('Input.dispatchMouseEvent', { type, ...at, ...more });
  await mouse('mouseMoved');
  page.mouse = mouse;
  // Positive = wheel up.
  page.wheel = async (delta, more = {}) => {
    await mouse('mouseWheel', { deltaX: 0, deltaY: -delta, ...more });
    await sleep(200);
  };
  return page;
}

export default async function (t) {
  const b = await t.browser();

  await t.test('off: the wheel scrolls the page', async () => {
    const page = await open(b, {});
    await page.wheel(-120);
    await page.waitFor(() => window.scrollY > 0, { timeout: 3000 });
    assert.equal(await volume(page), 50);
    await page.close();
  }, { live: true });

  await t.test('each notch changes the volume by the chosen step', async () => {
    const page = await open(b, { scrollVolume: true, scrollVolumeStep: '10' });
    await page.wheel(120);
    assert.equal(await volume(page), 60);
    assert.equal(await page.eval(() => document.getElementById('easytool-volume').textContent), '60%');
    await page.wheel(-120);
    await page.wheel(-120);
    assert.equal(await volume(page), 40);
    assert.equal(await page.eval(() => window.scrollY), 0, 'the page must not scroll');
    for (let i = 0; i < 8; i++) await page.wheel(120);
    assert.equal(await volume(page), 100, 'stops at 100');
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  await t.test('small trackpad movements add up to one step', async () => {
    const page = await open(b, { scrollVolume: true });
    const small = (n) => page.eval((n) => {
      for (let i = 0; i < n; i++) {
        document.querySelector('#movie_player video').dispatchEvent(
          new WheelEvent('wheel', { deltaY: -10, wheelDeltaY: 30, bubbles: true, cancelable: true }));
      }
    }, n);
    await small(3);
    assert.equal(await volume(page), 50);
    await small(1);
    assert.equal(await volume(page), 55);
    await page.close();
  }, { live: true });

  await t.test('scrolling up while muted unmutes quietly', async () => {
    const page = await open(b, { scrollVolume: true });
    await page.eval(() => document.getElementById('movie_player').mute());
    await page.wheel(-120);
    assert.equal(await volume(page), 'muted');
    await page.wheel(120);
    assert.equal(await volume(page), 5);
    await page.close();
  }, { live: true });

  await t.test('the volume is kept after a reload', async () => {
    const page = await open(b, { scrollVolume: true });
    await page.wheel(-120);
    assert.equal(await volume(page), 45);
    await page.reload({ settle: 3000 });
    await page.waitFor(() => document.getElementById('movie_player').getVolume() === 45, { timeout: 20000 });
    await page.close();
  }, { live: true });

  await t.test('with a key chosen, only scrolling with it held counts', async () => {
    const page = await open(b, { scrollVolume: true, scrollVolumeHold: 'shift' });
    await page.wheel(120);
    await page.wheel(120, { modifiers: CTRL });
    assert.equal(await volume(page), 50);
    await page.wheel(120, { modifiers: SHIFT });
    assert.equal(await volume(page), 55);
    // Browsers turn Shift + wheel into sideways scrolling.
    await page.mouse('mouseWheel', { deltaX: -120, deltaY: 0, modifiers: SHIFT });
    await sleep(200);
    assert.equal(await volume(page), 60);
    await page.close();
  }, { live: true });

  await t.test('right button: scrolling works and opens no menu, a plain click does', async () => {
    const page = await open(b, { scrollVolume: true, scrollVolumeHold: 'right' });
    const menuOpen = () => page.eval(() => {
      const m = document.querySelector('.ytp-contextmenu');
      return !!m && getComputedStyle(m).display !== 'none';
    });
    await page.wheel(120);
    assert.equal(await volume(page), 50);

    await page.mouse('mousePressed', { button: 'right', buttons: 2, clickCount: 1 });
    await page.wheel(120, { buttons: 2 });
    await page.mouse('mouseReleased', { button: 'right', clickCount: 1 });
    await sleep(500);
    assert.equal(await volume(page), 55);
    assert.equal(await menuOpen(), false, 'no menu after scrolling');

    await page.mouse('mousePressed', { button: 'right', buttons: 2, clickCount: 1 });
    await page.mouse('mouseReleased', { button: 'right', clickCount: 1 });
    await sleep(500);
    assert.equal(await menuOpen(), true, 'menu on a plain right click');
    assert.deepEqual(page.extensionErrors, []);
    await page.close();
  }, { live: true });

  // There the context menu event comes on press, before any scrolling.
  await t.test('right button on macOS and Linux: the menu waits for the release', async () => {
    const page = await open(b, { scrollVolume: true, scrollVolumeHold: 'right' });
    const seen = await page.eval(() => {
      const video = document.querySelector('#movie_player video');
      let menus = 0;
      video.addEventListener('contextmenu', () => menus++);
      const fire = (type, buttons) => video.dispatchEvent(new MouseEvent(type, { button: 2, buttons, bubbles: true, cancelable: true }));
      const out = [];
      fire('mousedown', 2); fire('contextmenu', 2); out.push(menus);
      video.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, wheelDeltaY: 120, buttons: 2, bubbles: true, cancelable: true }));
      fire('mouseup', 0); out.push(menus);
      fire('mousedown', 2); fire('contextmenu', 2); out.push(menus);
      fire('mouseup', 0); out.push(menus);
      return out;
    });
    assert.deepEqual(seen, [0, 0, 0, 1]);
    assert.equal(await volume(page), 55);
    await page.close();
  }, { live: true });

  await t.test('switching it off takes effect without a reload', async () => {
    const page = await open(b, { scrollVolume: true });
    await page.wheel(120);
    assert.equal(await volume(page), 55);
    await b.setSettings({});
    await sleep(500);
    await page.wheel(120);
    assert.equal(await volume(page), 55);
    await page.close();
  }, { live: true });
}
