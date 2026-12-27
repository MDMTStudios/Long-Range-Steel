// Phone play with real (multi-)touch events, in landscape and portrait.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.TEST_URL || 'http://127.0.0.1:5173', errors = [], done = [];
const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
await mkdir('screenshots', { recursive: true });

async function phone(name, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  await page.goto(base + '/?test=1&map=mountain');
  await page.waitForFunction(() => window.__steel?.state().ready && window.__steel.state().solution, {}, { timeout: 60000 });
  const fingers = new Map(), send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers].map(([id, [x, y]]) => ({ id, x, y })) });
  return {
    name, page, width, height,
    state: () => page.evaluate(() => window.__steel.state()),
    until: (f, arg) => page.waitForFunction(f, arg, { timeout: 20000 }),
    down: async (id, p) => { fingers.set(id, p); await send('touchStart'); },
    move: async (id, p) => { fingers.set(id, p); await send('touchMove'); },
    // touchEnd lists the fingers being lifted.
    up: async id => { const [x, y] = fingers.get(id); fingers.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ id, x, y }] }); },
    at: async selector => { const b = await page.locator(selector).boundingBox(); assert.ok(b, `${name}: ${selector} is on screen`); return [b.x + b.width / 2, b.y + b.height / 2]; },
    async tap(selector) { await this.down(9, await this.at(selector)); await this.up(9); },
    shot: file => page.screenshot({ path: `screenshots/${file}.png` }),
  };
}

const BUTTONS = ['#fire-button', '#touch-steady', '#touch-scope', '#touch-reload', '#touch-review', '#touch-zoom-in', '#touch-zoom-out', '#touch-prev', '#touch-next', '#menu-button', '#call-left', '#call-right', '#knob-e', '#knob-w', '[data-dial="f+"]', '[data-dial="f-"]'];
/** Every control is on screen, large enough for a thumb, on top, and clear of the others. */
async function checkLayout(p) {
  const boxes = await p.page.evaluate(list => list.map(q => {
    const e = document.querySelector(q), b = e.getBoundingClientRect(), top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return { q, l: b.left, t: b.top, r: b.right, b: b.bottom, reachable: e.contains(top) };
  }), BUTTONS);
  for (const a of boxes) {
    assert.ok(a.reachable, `${p.name}: ${a.q} can be touched`);
    assert.ok(a.l >= 0 && a.t >= 0 && a.r <= p.width && a.b <= p.height, `${p.name}: ${a.q} inside the screen`);
    assert.ok(a.r - a.l >= 34 && a.b - a.t >= 34, `${p.name}: ${a.q} is thumb sized`);
    for (const c of boxes) if (a !== c) assert.ok(a.r <= c.l || c.r <= a.l || a.b <= c.t || c.b <= a.t, `${p.name}: ${a.q} overlaps ${c.q}`);
  }
}

async function play(name, width, height, files, full) {
  const p = await phone(name, width, height), { page, state } = p, cx = width / 2, cy = height / 2;
  try {
    // The main menu: every choice on screen and thumb sized; every settings page fits sideways.
    for (const q of ['#open-campaign', '#open-training', '#open-settings']) { const b = await page.locator(q).boundingBox(); assert.ok(b.y >= 0 && b.y + b.height <= height && b.height >= 40, `${name}: ${q} shows without scrolling`); }
    if (files) await p.shot(name === 'portrait' ? '35-phone-portrait-home' : '33-phone-home');
    await p.tap('#open-settings');
    for (const tab of ['rifles', 'graphics', 'sound', 'realism', 'controls', 'dlc']) {
      await page.locator('#tab-' + tab).scrollIntoViewIfNeeded(); await p.tap('#tab-' + tab); assert.equal(await page.locator('#settings-' + tab).isVisible(), true, tab);
      assert.equal(await page.locator('#menu').evaluate(e => [...e.querySelectorAll('.screen-settings *')].every(x => { const b = x.getBoundingClientRect(); return !b.width || b.left >= 0 && b.right <= innerWidth + 1; })), true, `${name}: ${tab} fits sideways`);
      if (files && tab === 'realism') await p.shot(name === 'portrait' ? '36-phone-portrait-settings' : '34-phone-settings');
    }
    await page.locator('.screen-settings .back').scrollIntoViewIfNeeded(); await p.tap('.screen-settings .back'); await p.tap('#open-training');
    if (files) await p.shot(files[0]);
    if (name === 'portrait') {
      // An own rifle with its own drag curve fits the narrow workbench.
      await p.tap('#training-settings'); await p.tap('#tab-rifles'); await p.tap('#settings-equipment'); await page.locator('#rifle-select').selectOption('own'); await page.locator('#rifle-name').fill('Phone rifle');
      await page.locator('#profile-dragModel').selectOption('custom'); await page.locator('#profile-drag').fill('Mach Cd\n0 0.230\n0.8 0.230\n0.95 0.310\n1.05 0.400\n1.5 0.350\n2 0.300\n3 0.240');
      assert.match(await page.locator('#drag-summary').innerText(), /^7 points/); assert.equal(await page.locator('#equipment-dialog').evaluate(e => e.scrollWidth <= e.clientWidth), true, 'no sideways scrolling');
      for (const q of ['#profile-drag', '#drag-file-button', '#profile-twistInches', '#profile-lengthInches']) { await page.locator(q).scrollIntoViewIfNeeded(); const b = await page.locator(q).boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= width && b.height >= 30, q); }
      await page.locator('#profile-drag').scrollIntoViewIfNeeded(); await p.shot('31-phone-custom-rifle');
      await page.locator('#apply-loadout').click(); await page.locator('#equipment-dialog').waitFor({ state: 'hidden' }); assert.equal((await state()).loadout.rifleName, 'Phone rifle');
    }
    const [, beginY] = await p.at('#begin'); assert.ok(beginY < height - 20, `${name}: the start button shows without scrolling`);
    await p.tap('#begin'); await p.until(() => !window.__steel.state().paused);
    assert.equal((await state()).touch, true);
    await checkLayout(p);
    if (files) await p.shot(files[1]);
    await p.tap('#touch-scope'); assert.equal((await state()).scoped, true, 'one tap toggles the scope once');
    await checkLayout(p);
    if (!full) { await p.shot(`${files ? files[2] : '../../.local~/phone/' + name}`); done.push(name); return; }

    // The wind call: a tap is half a mile per hour, and the meter button copies the reading.
    const call = (await state()).call; await p.tap('#call-right'); await p.until(c => window.__steel.state().call === c, call + .5);
    await p.tap('#wind-text'); await p.until(() => { const s = window.__steel.state(); return Math.abs(s.call - s.meter.right) < .5; });
    await page.evaluate(() => { document.querySelector('#spread').click(); const e = document.querySelector('#wind-mode'); e.value = 'steady'; e.dispatchEvent(new Event('change')); }); // This test needs an exact hit.
    // Aim: the picture moves half as far as the finger, and a drag never fires.
    const before = await state();
    await p.down(1, [cx, cy]); await p.move(1, [cx + 40, cy - 20]); await p.move(1, [cx + 80, cy - 40]); await p.up(1);
    const after = await state(), perPixel = 2 * Math.tan(29 * Math.PI / 180) / before.viewZoom / height;
    assert.ok(Math.abs((after.aim.yaw - before.aim.yaw) / (40 * perPixel) - 1) < .02, 'yaw follows the finger');
    assert.ok(Math.abs((after.aim.pitch - before.aim.pitch) / (20 * perPixel) - 1) < .02, 'pitch follows the finger');
    await p.down(1, [cx, cy]); await p.up(1);
    await page.waitForTimeout(400); assert.equal((await state()).shots, 0, 'touching the range does not fire');

    // Pinch out and in; the aim stays put.
    await p.down(1, [cx - 40, cy]); await p.down(2, [cx + 40, cy]); await p.move(1, [cx - 60, cy]); await p.move(2, [cx + 60, cy]);
    await p.until(z => window.__steel.state().zoom === z, Math.round(before.zoom * 1.5)); assert.deepEqual((await state()).aim, after.aim);
    await p.move(1, [cx - 40, cy]); await p.move(2, [cx + 40, cy]); await p.up(1); await p.up(2);
    await p.until(z => window.__steel.state().zoom === z, before.zoom);

    // Turrets: dragging to the right dials up (or right), 13 pixels a click; a finger that rests changes nothing.
    const drag = async (selector, pixels) => { const [x, y] = await p.at(selector); await p.down(1, [x, y]); for (let i = 1; i <= 8; i++) await p.move(1, [x + pixels * i / 8, y]); return [x + pixels, y]; };
    await drag('#knob-e', 41); await p.up(1); await p.until(() => window.__steel.state().aim.elevation === .3);
    await drag('#knob-e', -14); await p.up(1); await p.until(() => window.__steel.state().aim.elevation === .2);
    await drag('#knob-e', -14); await p.up(1); await drag('#knob-e', -14); await p.up(1); await p.until(() => window.__steel.state().aim.elevation === 0);
    // The windage turret lies on its side: dragging down dials left, up dials right.
    { const [x, y] = await p.at('#knob-w'); await p.down(1, [x, y]); for (let i = 1; i <= 8; i++) await p.move(1, [x, y + 66 * i / 8]); } await p.until(() => window.__steel.state().aim.windage === -.5);
    const held = (await state()).aim.windage; await page.waitForTimeout(300); assert.equal((await state()).aim.windage, held); await p.up(1);

    // Choose 500 yd, dial the solution, hold steady with one thumb and fire with the other.
    // In the scope, the plate buttons lay the rifle on the plate they choose, there and back.
    { const was = await state(); if (!was.scoped) { await p.tap('#touch-scope'); await p.until(() => window.__steel.state().scoped); }
      const from = (await state()).aim.yaw; await p.tap('#touch-next'); await p.until(() => window.__steel.state().selected === 1); const to = (await state()).aim.yaw; assert.notEqual(to, from, 'the scope swings to the next plate');
      await p.tap('#touch-prev'); await p.until(() => window.__steel.state().selected === 0); await p.tap('#touch-next'); await p.until(() => window.__steel.state().selected === 1); assert.equal((await state()).aim.yaw, to);
      if (!was.scoped) { await p.tap('#touch-scope'); await p.until(() => !window.__steel.state().scoped); } }
    await p.until(() => window.__steel.state().selected === 1 && window.__steel.state().solution);
    await page.evaluate(() => { const s = window.__steel.state(), r = v => Math.round(v * 10) / 10; window.__steel.setAim({ ...window.__steel.sightAt(1), elevation: r(s.solution.elevation), windage: r(s.solution.windage) }); });
    await page.evaluate(() => window.__steel.setEye({ x: 0, y: 0, back: 0 })); await page.waitForTimeout(150); await p.shot(files[2]);
    const light = await page.evaluate(async png => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'), s = i.width / innerWidth; x.drawImage(i, i.width / 2 - 60 * s, i.height / 2 - 60 * s, 120 * s, 120 * s, 0, 0, 1, 1); return x.getImageData(0, 0, 1, 1).data[1]; }, (await page.screenshot()).toString('base64'));
    assert.ok(light > 50, 'the scope shows a picture: ' + light); await page.evaluate(() => window.__steel.setEye());
    await p.down(1, await p.at('#touch-steady')); assert.equal((await state()).steady, true);
    await p.down(2, await p.at('#fire-button')); await p.up(2);
    await p.until(() => window.__steel.state().shots === 1); assert.equal((await state()).steady, true, 'still steady after firing');
    await p.up(1); assert.equal((await state()).steady, false);
    await p.until(() => window.__steel.state().hits === 1 && window.__steel.state().flightCount === 0);
    assert.equal((await state()).shots, 1, 'one tap, one shot'); assert.equal((await state()).impact.plate.yards, 500);
    await p.tap('#touch-review'); assert.equal((await state()).review, true);
    await p.until(() => window.__steel.state().reviewed.parts); await p.shot('22-phone-review');
    const kept = await state(); await p.tap('#review-replay'); await p.until(() => window.__steel.state().replaying);
    await p.down(1, [cx, cy]); await p.up(1); await p.until(() => !window.__steel.state().replaying); // A tap stops it.
    assert.equal((await state()).shots, 1, 'a replay is not a shot'); assert.deepEqual((await state()).aim, kept.aim);
    await p.tap('#touch-review');
    await p.tap('#touch-reload'); await p.until(() => window.__steel.state().ammo === 5);

    // Pausing under a held thumb lets go of it.
    await p.down(1, await p.at('#touch-steady')); await p.tap('#menu-button'); await p.until(() => window.__steel.state().paused);
    assert.equal((await state()).steady, false); await p.up(1);
    done.push(name);
  } catch (e) { await page.screenshot({ path: `screenshots/mobile-failure-${name}.png` }); console.log(name, await state().catch(() => null), errors); throw e; }
}

try {
  // Two phones at a time: more would slow the software renderer too much.
  await Promise.all([
    play('landscape', 844, 390, ['12-phone-menu', '13-phone-range', '14-phone-scope'], true),
    (async () => {
      await play('portrait', 390, 844, ['15-phone-portrait-menu', '16-phone-portrait-range', '17-phone-portrait-scope'], false);
      await play('small-landscape', 667, 375, undefined, false);
      await play('common-landscape', 800, 360, undefined, false);
      await play('small-portrait', 375, 667, undefined, false);
    })(),
  ]);
  assert.deepEqual(errors, []);
  const report = { passed: true, screens: done, checks: ['control size, reach and overlap', 'aim', 'pinch', 'turret drag', 'plate buttons in the scope', 'steady and fire with two thumbs', '500 yd hit', 'review', 'reload', 'pause releases touches'], errors };
  await writeFile('screenshots/mobile-browser-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} finally { await browser.close(); }
