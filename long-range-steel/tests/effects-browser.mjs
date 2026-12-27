import { chromium } from '@playwright/test';
import { off, settings, training } from './menu.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } }), errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Unavailable')); });
const state = () => page.evaluate(() => window.__steel.state());
const ready = () => page.waitForFunction(() => window.__steel?.state().ready && window.__steel.state().solution, {}, { timeout: 60000 });
const changed = previous => page.waitForFunction(old => { const s = window.__steel.state().solution; return s && JSON.stringify(s) !== old; }, JSON.stringify(previous));
await mkdir('screenshots', { recursive: true });
try {
  await page.goto((process.env.TEST_URL || 'http://127.0.0.1:5173') + '/?test=1&map=desert'); await ready();
  await training(page);await off(page,'sway','spread');await page.locator('#wind-mode').selectOption('steady');
  await page.locator('#begin').click(); await page.keyboard.press('Digit5'); await ready();
  await page.keyboard.press('Escape'); await settings(page, 'realism', async () => {
  await page.screenshot({ path: 'screenshots/10-ballistic-effects.png' });
  // Each switch alone must change the 1,000 yd solution.
  for (const id of ['spinDrift', 'aerodynamicJump', 'coriolis', 'steppedBc']) {
    const before = (await state()).solution;
    await page.locator('#' + id).uncheck(); await changed(before);
    const without = (await state()).solution;
    await page.locator('#' + id).check(); await changed(without);
    assert.deepEqual((await state()).solution, before, id + ' restores');
  }
  const before = (await state()).solution;
  await page.locator('#bearingDeg').fill('90'); await page.locator('#bearingDeg').dispatchEvent('change'); await changed(before);
  assert.ok((await state()).solution.elevation < before.elevation, 'firing east needs less elevation');
  });
  // A solution calculated with every effect on hits when it is dialled and fired.
  await page.locator('#begin').click();
  await page.evaluate(() => { const s = window.__steel.state(), r = v => Math.round(v * 10) / 10; window.__steel.setAim({ ...window.__steel.sightAt(4), elevation: r(s.solution.elevation), windage: r(s.solution.windage) }); });
  await page.keyboard.press('KeyF'); await page.waitForFunction(() => window.__steel.state().hits === 1, {}, { timeout: 20000 });
  assert.equal((await state()).impact.plate.yards, 1000);
  await page.keyboard.press('Escape'); await page.reload(); await ready();
  assert.equal((await state()).physics.bearingDeg, 90, 'saved');
  await page.setViewportSize({ width: 860, height: 900 }); await page.locator('#open-settings').click(); await page.locator('#tab-realism').click();
  await page.locator('#powderFpsPerC').scrollIntoViewIfNeeded(); assert.equal(await page.locator('#powderFpsPerC').isVisible(), true);
  await page.screenshot({ path: 'screenshots/11-effects-compact.png' });
  assert.deepEqual(errors, []);
  const report = { passed: true, checks: ['each effect alone changes and restores the solution', 'bearing', 'hit at 1,000 yd with all effects', 'saved', 'compact layout'], errors };
  await writeFile('screenshots/effects-browser-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} catch (e) { await page.screenshot({ path: 'screenshots/effects-failure.png' }); console.log(await state().catch(() => null), errors); throw e; }
finally { await browser.close(); }
