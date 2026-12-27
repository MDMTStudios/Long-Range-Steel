// The main menu, its screens, the new settings, and settings saved by older versions.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = (process.env.TEST_URL || 'http://127.0.0.1:5173') + '/?test=1&map=desert', errors = [];
const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL || 'msedge', args: ['--enable-webgl', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => { HTMLElement.prototype.requestPointerLock = () => Promise.reject(new DOMException('Unavailable')); });
const state = () => page.evaluate(() => window.__steel.state()), until = (f, arg) => page.waitForFunction(f, arg, { timeout: 30000 });
const ready = () => page.waitForFunction(() => window.__steel?.state().ready && window.__steel.state().solution, {}, { timeout: 60000 });
const at = async screen => assert.equal((await state()).screen, screen), focus = () => page.evaluate(() => document.activeElement.id), key = k => page.keyboard.press(k);
await mkdir('screenshots', { recursive: true });
try {
  await page.goto(base); await ready(); await at('home');
  assert.deepEqual(await page.locator('.main-menu b').allInnerTexts(), ['CAMPAIGN', 'TRAINING', 'SETTINGS']);
  assert.equal(await page.locator('#begin').isVisible(), false); await page.screenshot({ path: 'screenshots/33-main-menu.png' });

  // By keyboard alone: into each screen, and Escape back to where it was opened.
  for (const name of ['campaign', 'settings']) { await page.locator('#open-' + name).focus(); await key('Enter'); await at(name); await key('Escape'); await at('home'); assert.equal(await focus(), 'open-' + name); }
  await key('Escape'); await at('home');
  await page.locator('#open-campaign').click(); await page.locator('#campaign-training').click(); await at('training'); assert.equal(await focus(), 'begin'); await key('Escape'); await at('home');
  await page.locator('#open-settings').click(); assert.equal(await focus(), 'tab-rifles');
  for (const tab of ['graphics', 'sound', 'realism', 'controls', 'dlc', 'rifles']) { await key('ArrowRight'); assert.equal(await focus(), 'tab-' + tab); assert.deepEqual(await page.locator('[role=tabpanel]:visible').evaluateAll(l => l.map(e => e.id)), ['settings-' + tab]); if (tab !== 'rifles') await page.screenshot({ path: `screenshots/34-settings-${tab}.png` }); }
  assert.match(await page.locator('#settings-rifle').innerText(), /LR-01/);
  await page.locator('#settings-equipment').click(); await page.locator('#equipment-dialog').waitFor(); await key('Escape'); await page.locator('#equipment-dialog').waitFor({ state: 'hidden' }); await at('settings');

  // Picture quality changes the pixels drawn, shadows their picture, and volume the sound.
  await page.locator('#tab-graphics').click(); const ratio = {};
  for (const q of ['low', 'medium', 'high', 'auto']) { await page.locator('#quality').selectOption(q); ratio[q] = (await state()).pixelRatio; }
  assert.ok(ratio.low < ratio.medium && ratio.medium < ratio.auto && ratio.auto < ratio.high, JSON.stringify(ratio));
  for (const [s, size] of [['off', 0], ['low', 1024], ['high', 4096], ['auto', 2048]]) { await page.locator('#shadows').selectOption(s); assert.equal((await state()).shadowMap, size); await page.waitForTimeout(250); }
  await page.locator('#quality').selectOption('medium'); await page.locator('#shadows').selectOption('low');
  await page.locator('#tab-sound').click(); await page.locator('#volume').fill('40'); assert.equal((await state()).volume, .4);

  // Settings from a paused session come back to it, and the session is kept through the main menu.
  await key('Escape'); await at('home'); await page.locator('#open-training').click(); await page.locator('#begin').click(); await until(() => !window.__steel.state().paused);
  await key('KeyF'); await until(() => window.__steel.state().shots === 1 && window.__steel.state().flightCount === 0); await key('Escape'); await until(() => window.__steel.state().paused); await at('training'); await key('Escape'); await at('training');
  await page.screenshot({ path: 'screenshots/35-paused.png' });
  await page.locator('#training-settings').click(); await at('settings'); await page.locator('.screen-settings .back').click(); await at('training');
  await page.locator('.screen-training .back').click(); await at('home'); assert.match(await page.locator('#training-note').innerText(), /waiting/);
  await page.locator('#open-training').click(); await page.locator('#begin').click(); await until(() => !window.__steel.state().paused); assert.equal((await state()).shots, 1, 'session kept');

  // Another range reloads the page and returns to Training; a normal start opens the main menu. Choices are saved.
  await key('Escape'); await page.locator('#map-select').selectOption('canyon'); await page.waitForURL('**map=canyon'); await ready(); await at('training');
  await page.reload(); await ready(); await at('home'); assert.equal((await state()).shadowMap, 1024); assert.equal((await state()).volume, .4); assert.equal((await state()).pixelRatio, ratio.medium);

  // What version 1.0.26122719 saved loads unchanged; nonsense in the new settings is ignored.
  await page.evaluate(() => { const old = JSON.parse(localStorage.getItem('long-range-steel-v1')); for (const k of ['volume', 'quality', 'shadows']) delete old[k]; Object.assign(old, { sway: false, windVariation: 40, muted: true }); localStorage.setItem('long-range-steel-v1', JSON.stringify(old)); });
  await page.reload(); await ready(); let s = await state(); assert.equal(s.windVariation, 40); assert.equal(await page.locator('#sway').isChecked(), false); assert.equal(await page.locator('#mute').isChecked(), true); assert.equal(s.volume, 1); assert.equal(s.shadowMap, 2048);
  await page.evaluate(() => { const old = JSON.parse(localStorage.getItem('long-range-steel-v1')); Object.assign(old, { volume: 'loud', quality: 'toString', shadows: 7 }); localStorage.setItem('long-range-steel-v1', JSON.stringify(old)); });
  await page.reload(); await ready(); s = await state(); assert.equal(s.volume, 1); assert.equal(s.shadowMap, 2048); assert.equal(s.pixelRatio, ratio.auto);
  assert.deepEqual(errors, []);
  const report = { passed: true, pixelRatio: ratio, checks: ['three choices', 'keyboard', 'Escape', 'six settings pages', 'workbench', 'quality', 'shadows', 'volume', 'session kept', 'range change', 'saved', 'older settings'], errors };
  await writeFile('screenshots/menu-browser-report.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
} catch (e) { await page.screenshot({ path: 'screenshots/menu-failure.png' }); console.log(await state().catch(() => null), errors); throw e; }
finally { await browser.close(); }
