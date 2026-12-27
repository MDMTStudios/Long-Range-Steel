// Shot spread, hit chance, shot review and replay, with a fixed seed.
import { chromium } from '@playwright/test';
import { settings, training } from './menu.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } }), errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Unavailable')); });
const state = () => page.evaluate(() => window.__steel.state());
const until = (f, arg) => page.waitForFunction(f, arg, { timeout: 30000 });
const ready = () => until(() => window.__steel?.state().ready && window.__steel.state().odds !== undefined);
const set = async (id, value) => { await page.locator('#' + id).fill(String(value)); await page.locator('#' + id).dispatchEvent('change'); };
async function shoot() {
  const before = await state();
  await page.evaluate(() => { const s = window.__steel.state(), r = v => Math.round(v * 10) / 10; window.__steel.setAim({ ...window.__steel.sightAt(4), elevation: r(s.solution.elevation), windage: r(s.solution.windage) }); });
  await page.keyboard.press('KeyF'); await until(n => { const s = window.__steel.state(); return s.shots === n && s.hits + s.misses === n && s.flightCount === 0; }, before.shots + 1);
  return state();
}
async function start(query) {
  await page.goto((process.env.TEST_URL || 'http://127.0.0.1:5173') + '/?test=1&map=desert' + query); await ready(); await training(page); await page.locator('#wind-mode').selectOption('steady'); await ready();
  await page.locator('#begin').click(); await page.keyboard.press('Digit5'); await until(() => window.__steel.state().selected === 4 && window.__steel.state().odds !== undefined);
}
await mkdir('screenshots', { recursive: true });
try {
  await start('&seed=5');
  const first = await state(); assert.equal(first.spread, true, 'on by default'); assert.ok(first.odds > .95 && first.odds < 1, String(first.odds));
  const shown = async () => page.locator('#guide-odds').textContent(); assert.match(await shown(), />99%/);

  // Worse ammunition lowers the chance; switching everything off makes the shot certain.
  await page.keyboard.press('Escape'); await settings(page, 'realism', async () => {
  const changed = old => until(o => { const v = window.__steel.state().odds; return v !== undefined && v !== o; }, old);
  await set('velocitySdFps', 40); await changed(first.odds); const worse = (await state()).odds; assert.ok(worse < .95 && worse > .2, String(worse)); assert.match(await shown(), new RegExp(` ${Math.round(worse * 100)}%`));
  await page.screenshot({ path: 'screenshots/20-shot-spread.png' });
  await page.locator('#sway').uncheck(); await page.locator('#spread').uncheck(); await until(() => window.__steel.state().odds > .999);
  await page.locator('#sway').check(); await page.locator('#spread').check(); await changed(1); await set('velocitySdFps', 10); await until(o => Math.abs(window.__steel.state().odds - o) < 1e-9, first.odds);
  });
  await page.locator('#begin').click();

  // Two shots with the same dial land apart, and the parts of each miss add up.
  const one = await shoot(); await page.waitForTimeout(1400); const two = await shoot();
  assert.notDeepEqual(one.draw, two.draw); assert.ok(Math.hypot(one.impact.point.x - two.impact.point.x, one.impact.point.y - two.impact.point.y) > .005);
  await page.keyboard.press('KeyV'); await until(() => window.__steel.state().reviewed.parts);
  const parts = (await state()).reviewed.parts;
  for (const k of ['x', 'y']) assert.ok(Math.abs(parts.aim[k] + parts.wind[k] + parts.hold[k] + parts.rifle[k] + parts.velocity[k] - parts.total[k]) < 1e-9);
  assert.match(await page.locator('#review-data').textContent(), /Your aim and dial.*Unsteady hold.*Rifle and ammunition.*Velocity/);
  await page.screenshot({ path: 'screenshots/21-shot-review.png' });

  // Back to shot 1: flown again from its inputs, it lands on the same spot to the last digit.
  await page.keyboard.press('Comma'); await until(() => window.__steel.state().reviewed.number === 1);
  assert.deepEqual((await state()).reviewed.impact.point, one.impact.point); assert.match(await page.locator('#review-title').textContent(), /SHOT 1 OF 2/);
  await page.waitForTimeout(1000); await page.locator('#review-replay').click(); await until(() => window.__steel.state().replaying); assert.equal((await state()).scoped, true);
  await page.waitForTimeout(700); await page.screenshot({ path: 'screenshots/23-replay.png' });
  await until(() => !window.__steel.state().replaying);
  const after = await state(); assert.equal(after.scoped, false); assert.equal(after.shots, 2); assert.equal(after.hits, two.hits); assert.equal(after.ammo, two.ammo); assert.deepEqual(after.aim, two.aim);
  await page.keyboard.press('KeyP'); await until(() => window.__steel.state().replaying); await page.keyboard.press('KeyF'); await until(() => !window.__steel.state().replaying);
  assert.equal((await state()).shots, 2, 'stopping a replay does not fire');

  // The same seed repeats the scatter in a new session; another seed does not.
  await start('&seed=5'); assert.deepEqual((await shoot()).draw, one.draw);
  await start('&seed=6'); assert.notDeepEqual((await shoot()).draw, one.draw);
  await page.keyboard.press('Escape'); await settings(page, 'realism', () => set('groupMoa', 1.5)); await page.reload(); await ready();
  assert.equal((await state()).spreadSize.groupMoa, 1.5, 'saved');
  assert.deepEqual(errors, []);
  const report = { passed: true, hitChanceAt1000Yards: first.odds, checks: ['hit chance follows the settings', 'shots differ', 'parts of a miss add up', 'old shot recomputed exactly', 'replay not scored', 'seed', 'saved'], errors };
  await writeFile('screenshots/spread-browser-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} catch (e) { await page.screenshot({ path: 'screenshots/spread-failure.png' }); console.log(await state().catch(() => null), errors); throw e; }
finally { await browser.close(); }
