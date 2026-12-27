// Reading the wind: flags, meter, wind call, gusts, and what a wrong call does.
import { chromium } from '@playwright/test';
import { off, settings, training, wind } from './menu.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } }), errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Unavailable')); });
const state = () => page.evaluate(() => window.__steel.state());
const until = (f, arg) => page.waitForFunction(f, arg, { timeout: 30000 });
const card = () => until(() => window.__steel?.state().ready && window.__steel.state().odds !== undefined);
const set = async (id, value) => { await page.locator('#' + id).fill(String(value)); await page.locator('#' + id).dispatchEvent('change'); };
const text = id => page.locator('#' + id).textContent();
const dial = () => page.evaluate(() => { const s = window.__steel.state(), r = v => Math.round(v * 10) / 10; window.__steel.setAim({ ...window.__steel.sightAt(4), elevation: r(s.solution.elevation), windage: r(s.solution.windage) }); });
async function fire() {
  const n = (await state()).shots + 1;
  await page.waitForTimeout(1400); await page.keyboard.press('KeyF');
  await until(k => { const s = window.__steel.state(); return s.shots === k && s.hits + s.misses === k && s.flightCount === 0; }, n);
  return state();
}
await mkdir('screenshots', { recursive: true });
try {
  await page.goto((process.env.TEST_URL || 'http://127.0.0.1:5173') + '/?test=1&map=desert&seed=33'); await card(); await training(page);
  // By default the wind is unknown and the card says only what a shooter could know.
  const first = await state(); assert.equal(first.windMode, 'unknown'); assert.equal(await page.locator('#wind-speed').isVisible(), false);
  await page.locator('#begin').click(); await page.keyboard.press('Digit5'); await until(() => window.__steel.state().selected === 4 && window.__steel.state().odds !== undefined);
  assert.match(await text('wind-text'), /METER [\d.]+ mph/); assert.match(await text('guide-odds'), /IF CALL IS RIGHT/); assert.match(await text('guide-mph'), /1 MPH WRONG = 0\.\d\d MIL/);
  await page.screenshot({ path: 'screenshots/24-wind-card.png' });

  // The call drives the solution; the meter button copies the local reading.
  const before = await state(); for (let i = 0; i < 4; i++) await page.keyboard.press('KeyM');
  await until(c => window.__steel.state().call === c && window.__steel.state().odds !== undefined, before.call + 2);
  const moved = await state(); assert.ok(Math.abs((before.solution.windage - moved.solution.windage) / (2 * moved.perMph) - 1) < .1, 'two mph more to the right needs two mph of left windage');
  await page.keyboard.press('KeyB'); await until(() => { const s = window.__steel.state(); return Math.abs(s.call - s.meter.right) < .5; });

  // Flags differ along the range and move with time.
  const one = (await state()).flags; await page.waitForTimeout(4000); const two = (await state()).flags;
  assert.ok(one.length >= 3 && one.length < 5); assert.ok(one.some((f, i) => Math.abs(f.degrees - two[i].degrees) > .3)); assert.ok(Math.max(...two.map(f => f.degrees)) - Math.min(...two.map(f => f.degrees)) > .5);

  // Same dial, perfect hold and ammunition: gusts alone spread the shots.
  await page.keyboard.press('Escape'); await off(page, 'sway', 'spread'); await page.locator('#begin').click(); await card(); await dial();
  const gusts = []; for (let i = 0; i < 3; i++) gusts.push((await fire()).impact.point.x); assert.ok(Math.max(...gusts) - Math.min(...gusts) > .05, 'gusts move the impact: ' + gusts);

  // Known 10 mph with no changes: a call of zero misses downwind, and the review blames the wind.
  await page.keyboard.press('Escape'); await settings(page, 'conditions', async () => { await page.locator('#wind-mode').selectOption('set'); assert.equal(await page.locator('#wind-speed').isVisible(), true);
    await set('wind-speed', 10); await set('wind-variation', 0); }); await page.locator('#begin').click(); await card();
  let s = await state(); assert.equal(s.call, 10); for (const f of s.flags) { assert.ok(Math.abs(f.degrees - 40) < .01, 'four degrees per mph'); assert.ok(Math.abs(f.turn) < .01, 'pointing right'); }
  for (let i = 0; i < 20; i++) await page.keyboard.press('KeyN'); await until(() => window.__steel.state().call === 0 && window.__steel.state().odds !== undefined); await dial();
  const wrong = await fire(); assert.notEqual(wrong.impact.kind, 'steel');
  await page.keyboard.press('KeyV'); await until(() => window.__steel.state().reviewed.parts); s = await state();
  assert.ok(s.reviewed.parts.wind.x > 2 && Math.abs(s.reviewed.parts.aim.x) < .1, JSON.stringify(s.reviewed.parts)); assert.match(await text('review-data'), /Wind misjudged/);
  await page.screenshot({ path: 'screenshots/25-wind-review.png' }); await page.keyboard.press('KeyV');
  // Weather that is not wind leaves the call alone, and the review keeps quiet until the bullet lands.
  await page.keyboard.press('Escape'); await settings(page, 'conditions', () => set('temperature', 16)); await page.locator('#begin').click(); await card(); assert.equal((await state()).call, 0, 'temperature keeps the wind call');
  await page.waitForTimeout(1400); await page.keyboard.press('KeyF'); await until(() => window.__steel.state().flightCount === 1); await page.keyboard.press('KeyV');
  assert.equal(await text('review-result'), 'IN FLIGHT'); await until(() => window.__steel.state().flightCount === 0); assert.match(await text('review-result'), /MISS/); await page.keyboard.press('KeyV');
  await page.keyboard.press('KeyR'); await until(() => window.__steel.state().ammo === 5); // The magazine was empty.
  await page.keyboard.press('KeyB'); await until(() => window.__steel.state().call === 10 && window.__steel.state().odds !== undefined); await dial();
  assert.equal((await fire()).impact.kind, 'steel', 'the right call hits');
  // Through the scope at the far flag.
  await page.evaluate(() => { const f = window.__steel.sightAt(4); window.__steel.setAim({ ...f, elevation: 0, windage: 0 }); }); await page.keyboard.press('Space'); await page.mouse.wheel(0, -1500); await page.waitForTimeout(800);
  await page.screenshot({ path: 'screenshots/26-wind-flag.png' }); await page.keyboard.press('Space');

  // Steady wind keeps the exact card of before; settings survive a reload.
  await page.keyboard.press('Escape'); await wind(page,'steady'); await card();
  assert.equal(await page.locator('#wind-call').isVisible(), false); assert.match(await text('wind-text'), /^10\.0 mph →$/);
  await page.reload(); await card(); assert.equal((await state()).windMode, 'steady'); assert.equal((await state()).windVariation, 0);
  assert.deepEqual(errors, []);
  const report = { passed: true, checks: ['unknown by default', 'call drives the card', 'meter', 'flags differ and move', 'gusts move impacts', 'wrong call misses, right call hits', 'review names the wind', 'steady wind', 'saved'], errors };
  await writeFile('screenshots/wind-browser-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} catch (e) { await page.screenshot({ path: 'screenshots/wind-failure.png' }); console.log(await state().catch(() => null), errors); throw e; }
finally { await browser.close(); }
