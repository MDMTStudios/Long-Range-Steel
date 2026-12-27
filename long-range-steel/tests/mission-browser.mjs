// Dead Air, played through the real page: every target hit with a led shot, then a ride that fails at the captain.
// Needs the campaign's files in public/campaign. Its pictures go to screenshots/campaign, which is not published.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const base = (process.env.TEST_URL || 'http://127.0.0.1:5173') + '/?test=1&map=desert', errors = [], shots = 'screenshots/campaign/';
const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--enable-webgl', '--enable-unsafe-swiftshader', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Unavailable')); });
const state = () => page.evaluate(() => window.__mission.state()), panel = title => page.waitForFunction(t => window.__mission?.state().panel === t, title, { timeout: 90000 });
const button = label => page.locator('#mission-buttons button', { hasText: label }).click();
/** Stops the clock at `at`, aims with the lead worked out by the game's own solver, and fires. */
const shoot = (id, at, lead = true) => page.evaluate(async ([id, at, lead]) => {
  const m = window.__mission; m.steady(); m.freeze(false); m.seek(at); m.freeze(); await m.aimAt(id);
  if (!lead) m.look(m.state().yaw + .02, m.state().pitch);
  await m.fire(); m.freeze(false); return m.state();
}, [id, at, lead]);
await mkdir(shots, { recursive: true });
try {
  await page.goto(base); await page.waitForFunction(() => window.__steel?.state().ready, {}, { timeout: 60000 });
  await page.locator('#open-campaign').click(); assert.match(await page.locator('#campaign-status').innerText(), /Not completed/);
  await page.locator('#campaign-start').click(); await panel('Dead Air'); await page.screenshot({ path: shots + '01-briefing.png' });
  await button('BOARD'); await page.waitForFunction(() => window.__mission.state().riding && !window.__mission.state().paused);
  const before = (await state()).ms; await page.waitForTimeout(600); assert.ok((await state()).ms > before, 'the ride runs');
  await page.keyboard.press('Escape'); await panel('Paused'); const held = (await state()).ms; await page.waitForTimeout(300); assert.equal((await state()).ms, held, 'paused'); await button('RESUME');
  let s;
  // Before his window the roof sentry is in the world but behind his chimney; the boat is already at sea.
  for (const [name, at, id] of [['wait', 6000, 'S1'], ['step', 11000, 'S1']]) { await page.evaluate(async ([at, id]) => { const m = window.__mission; m.steady(); m.seek(at); m.freeze(); await m.aimAt(id); m.scope(true); m.zoom(id === 'S3' ? 8 : 2); }, [at, id]); await page.waitForTimeout(150); await page.screenshot({ path: `${shots}02-${name}.png` }); await page.evaluate(() => { window.__mission.scope(false); window.__mission.freeze(false); }); }
  for (const [id, at] of [['S1', 13500], ['S2', 34000], ['S3', 53000], ['S4', 72000], ['S5', 91000], ['S6', 110800], ['S7', 132800], ['P1', 176000]]) {
    await page.evaluate(async ([id, at]) => { const m = window.__mission; m.steady(); m.seek(at); m.freeze(); await m.aimAt(id); m.scope(true); m.zoom(id === 'S1' ? 1 : id === 'S3' ? 8 : 4); }, [id, at]);
    await page.waitForTimeout(120); await page.screenshot({ path: `${shots}02-${id}-scope.png` }); await page.evaluate(() => window.__mission.scope(false));
    s = await shoot(id, at); assert.equal(s.lastShot.hit, id, `${id} is hit`); assert.equal(s.results[id], 'hit');
    await page.waitForFunction(id => window.__mission.state().down.includes(id), id); await page.waitForTimeout(700); await page.screenshot({ path: `${shots}03-${id}-down.png` });
  }
  assert.equal(s.status, 'riding', 'the ride goes on to the station');
  await page.evaluate(() => window.__mission.seek(179950)); await panel('Two short whistles'); await page.screenshot({ path: shots + '04-won.png' });
  assert.match(await page.locator('#mission-text').innerText(), /7 of 7/);
  // Again: a patrolman missed, a shot at nobody, then the captain missed.
  await button('RIDE AGAIN'); await page.waitForFunction(() => window.__mission.state().riding && window.__mission.state().ms < 2000);
  s = await shoot('S1', 13000, false); assert.equal(s.lastShot.hit, null); assert.equal(s.results.S1, 'miss'); assert.equal(s.status, 'riding');
  s = await page.evaluate(async () => { const m = window.__mission; m.seek(100000); m.freeze(); await m.fire(); m.freeze(false); return m.state(); }); assert.equal(Object.keys(s.results).filter(k => s.results[k] === 'miss').length, 1, 'a shot at nobody settles nothing');
  s = await shoot('P1', 176500, false); assert.equal(s.results.P1, 'miss'); assert.equal(s.status, 'failed');
  await panel('Mission failed'); await page.screenshot({ path: shots + '05-failed.png' });
  await button('MAIN MENU'); await page.waitForFunction(() => !window.__mission && window.__steel.state().screen === 'campaign');
  assert.match(await page.locator('#campaign-status').innerText(), /Completed\. Best: 7 of 7/, 'a later failure does not undo the win');
  assert.equal(await page.evaluate(() => document.querySelector('#mission').classList.contains('hidden')), true);
  // The range still works after the mission gave its screen back.
  await page.keyboard.press('Escape'); await page.locator('#open-training').click(); await page.locator('#begin').click(); await page.waitForFunction(() => !window.__steel.state().paused);
  // On a phone: the touch buttons fire and raise the scope.
  await page.close();
  const phone = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }); phone.on('pageerror', e => errors.push(e.message));
  await phone.goto(base); await phone.waitForFunction(() => window.__steel?.state().ready, {}, { timeout: 60000 });
  await phone.locator('#open-campaign').tap(); await phone.locator('#campaign-start').tap(); await phone.waitForFunction(() => window.__mission?.state().panel === 'Dead Air', {}, { timeout: 90000 });
  await phone.locator('#mission-buttons button').first().tap(); await phone.waitForFunction(() => window.__mission.state().riding && !window.__mission.state().paused);
  await phone.locator('#mission-scope').tap(); await phone.locator('#mission-in').tap(); let p = await phone.evaluate(() => window.__mission.state()); assert.equal(p.scoped, true); assert.ok(p.power > 1 && p.power <= 8);
  await phone.locator('#mission-fire').tap(); await phone.waitForFunction(() => window.__mission.state().shots === 1);
  const y = p.yaw; await phone.touchscreen.tap(300, 150); const cdp = await phone.context().newCDPSession(phone);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 150 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 360, y: 150 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.ok((await phone.evaluate(() => window.__mission.state().yaw)) > y, 'dragging right turns the rifle right');
  await phone.screenshot({ path: shots + '06-phone.png' }); await phone.locator('#mission-pause').tap(); await phone.waitForFunction(() => window.__mission.state().panel === 'Paused');
  assert.deepEqual(errors, []);
  console.log('mission browser test passed');
} catch (error) {  console.error(errors); throw error; } finally { await browser.close(); }
