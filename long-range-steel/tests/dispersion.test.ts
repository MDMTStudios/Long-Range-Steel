import test from 'node:test';
import assert from 'node:assert/strict';
import { BallisticsAdapter, DEFAULT_CONDITIONS, PLATES, atZ, sightAt } from '../src/ballistics';
import { DEFAULT_SPREAD, FIVE_SHOT_FACTOR, NO_DRAW, drawShot, groupSigma, hitChance, normal, normalCdf, plateChance, random, wobble } from '../src/dispersion';
import { plateCrossing } from '../src/physics';

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map(x => (x - m) ** 2))); };
const correlation = (a: number[], b: number[]) => { const x = mean(a), y = mean(b); return mean(a.map((v, i) => (v - x) * (b[i] - y))) / (sd(a) * sd(b)); };
const extremeSpread = (g: { yaw: number; pitch: number }[]) => Math.max(...g.flatMap((a, i) => g.slice(i + 1).map(b => Math.hypot(a.yaw - b.yaw, a.pitch - b.pitch))));

test('the same seed and shot number repeat a shot; others differ', () => {
  assert.deepEqual(drawShot(7, 3, DEFAULT_SPREAD), drawShot(7, 3, DEFAULT_SPREAD));
  // Order of drawing does not matter: shot 3 is the same without shots 1 and 2.
  drawShot(7, 1, DEFAULT_SPREAD);
  const all = [drawShot(7, 3, DEFAULT_SPREAD), drawShot(7, 4, DEFAULT_SPREAD), drawShot(8, 3, DEFAULT_SPREAD)].map(d => d.fps);
  assert.equal(new Set(all).size, 3);
  const none = drawShot(7, 3, { velocitySdFps: 0, groupMoa: 0, wobbleMil: 0 });
  for (const k of ['fps', 'yaw', 'pitch'] as const) assert.equal(Math.abs(none[k] - NO_DRAW[k]), 0);
});

test('shots follow the spread that was entered', () => {
  const n = 40000, spread = { velocitySdFps: 12, groupMoa: 1, wobbleMil: 0 };
  const draws = Array.from({ length: n }, (_, i) => drawShot(42, i, spread)), sigma = groupSigma(1);
  for (const [values, expected] of [[draws.map(d => d.fps), 12], [draws.map(d => d.yaw), sigma], [draws.map(d => d.pitch), sigma]] as const) {
    assert.ok(Math.abs(mean([...values])) < 4 * expected / Math.sqrt(n));
    assert.ok(Math.abs(sd([...values]) / expected - 1) < .015);
  }
  assert.ok(Math.abs(correlation(draws.map(d => d.fps), draws.map(d => d.pitch))) < .02);
  assert.ok(Math.abs(correlation(draws.map(d => d.yaw), draws.map(d => d.pitch))) < .02);
  assert.ok(Math.abs(correlation(draws.slice(1).map(d => d.yaw), draws.slice(0, -1).map(d => d.yaw))) < .02, 'neighbouring shots are independent');
  const sixtyEight = draws.filter(d => Math.abs(d.fps) < 12).length / n;
  assert.ok(Math.abs(sixtyEight - .6827) < .01);
});

test('group sizes match published extreme-spread statistics', () => {
  // Two shots: exactly sqrt(pi) sigma. Ten shots: 3.813 sigma, DTIC ADA006586, Table 1.
  for (const [shots, factor] of [[2, Math.sqrt(Math.PI)], [5, FIVE_SHOT_FACTOR], [10, 3.813]]) {
    const groups = 12000, sizes = Array.from({ length: groups }, (_, g) => extremeSpread(Array.from({ length: shots }, (_, i) => drawShot(5, g * shots + i, { velocitySdFps: 0, groupMoa: 1, wobbleMil: 0 }))));
    assert.ok(Math.abs(mean(sizes) / groupSigma(1) / factor - 1) < .015, `${shots} shots: ${mean(sizes) / groupSigma(1)}`);
  }
});

test('wobble has the size entered, is smooth, repeats by seed and has no period', () => {
  const step = .02, n = 200000, points = Array.from({ length: n }, (_, i) => wobble(3, i * step));
  for (const axis of ['yaw', 'pitch'] as const) {
    const v = points.map(p => p[axis]);
    assert.ok(Math.abs(mean(v)) < .06); assert.ok(Math.abs(sd(v) - 1) < .04, `${axis} ${sd(v)}`);
    assert.ok(Math.max(...v.slice(1, 50000).map((x, i) => Math.abs(x - v[i]))) < .5, 'no jumps');
    // A repeating pattern would show as a high correlation at its period.
    for (let lag = 250; lag < 6000; lag += 25) assert.ok(Math.abs(correlation(v.slice(0, 20000), v.slice(lag, lag + 20000))) < .45, `lag ${lag * step} s`);
  }
  assert.ok(Math.abs(correlation(points.map(p => p.yaw), points.map(p => p.pitch))) < .06);
  assert.deepEqual(wobble(3, 12.34), wobble(3, 12.34)); assert.notDeepEqual(wobble(3, 12.34), wobble(4, 12.34));
});

test('plate chances agree with known distributions', () => {
  for (const [z, p] of [[0, .5], [1, .8413447], [1.96, .9750021], [-2.5, .0062097]]) assert.ok(Math.abs(normalCdf(z) - p) < 2e-7);
  // Round plate, centred: Rayleigh, 1 - exp(-r^2 / 2 sigma^2).
  for (const r of [.3, 1, 2, 4]) assert.ok(Math.abs(plateChance({ width: 2 * r, height: 2 * r, shape: 'round' }, 0, 0, 1, 1) - (1 - Math.exp(-r * r / 2))) < 1e-6, `r ${r}`);
  assert.ok(Math.abs(plateChance({ width: 2, height: 2, shape: 'square' }, 0, 0, 1, 1) - .6826895 ** 2) < 1e-6);
  const plate = { width: .5, height: .5, shape: 'round' as const };
  assert.ok(plateChance(plate, 0, 0, 0, 0) > .9999); assert.ok(plateChance(plate, .3, 0, 0, 0) < 1e-6);
});

test('predicted hit chance matches shots flown through the solver', async () => {
  const adapter = new BallisticsAdapter(); await adapter.init();
  const c = { ...DEFAULT_CONDITIONS, windMph: 10 }, spread = { velocitySdFps: 25, groupMoa: 4, wobbleMil: .2 }, hold = .2;
  for (const plate of [PLATES[3], PLATES[4]]) {
    const { elevation, windage } = await adapter.guidance(c, plate), predicted = await adapter.odds(c, plate, { elevation, windage }, spread, hold);
    const n = 500, range = Math.hypot(plate.x, plate.z) * 1.1 + 2; let hits = 0;
    for (let i = 0; i < n; i++) {
      const d = drawShot(11, i, spread), next = random(11, 99, i), a = sightAt(plate);
      const path = await adapter.trajectory(c, { yaw: a.yaw + d.yaw + normal(next) * hold / 1000, pitch: a.pitch + d.pitch + normal(next) * hold / 1000, elevation, windage }, range, d.fps);
      for (let j = 1; j < path.length; j++) if (plateCrossing(path[j - 1], path[j], plate)) { hits++; break; }
    }
    assert.ok(predicted > .2 && predicted < .95, `a telling case: ${predicted}`);
    assert.ok(Math.abs(hits / n - predicted) < 3 * Math.sqrt(predicted * (1 - predicted) / n), `${plate.yards} yd: predicted ${predicted}, flew ${hits / n}`);
  }
});

test('velocity spread matters more with distance; no spread is a certain hit', async () => {
  const adapter = new BallisticsAdapter(); await adapter.init();
  const c = DEFAULT_CONDITIONS, far = PLATES[4], solution = await adapter.guidance(c, far);
  const odds = (velocitySdFps: number, groupMoa: number, hold = 0) => adapter.odds(c, far, solution, { velocitySdFps, groupMoa, wobbleMil: 0 }, hold);
  assert.ok(await odds(0, 0) > .999);
  const [ten, thirty] = [await odds(10, .75), await odds(30, .75)]; assert.ok(ten > thirty);
  assert.ok(await odds(10, 2) < ten); assert.ok(await odds(10, .75, .3) < ten);
  // A faster bullet strikes higher.
  const at = async (fps: number) => atZ(await adapter.trajectory(c, { ...sightAt(far), elevation: solution.elevation, windage: solution.windage }, undefined, fps), far.z)!.y;
  assert.ok(await at(20) > await at(0)); assert.ok(await at(0) > await at(-20));
});

test('hit chance is exact when velocity spread alone decides', () => {
  // The impact moves `rise` per standard deviation, so the plate spans +-half/rise of a normal distribution.
  const plate = { width: 1, height: 1, shape: 'square' as const };
  for (const rise of [.2, 1, 4, 12]) { const exact = 2 * normalCdf(.5 / rise) - 1, found = hitChance(plate, .01, .01, z => ({ x: 0, y: rise * z })); assert.ok(Math.abs(found - exact) < .002, `${rise}: ${found} vs ${exact}`); }
});
