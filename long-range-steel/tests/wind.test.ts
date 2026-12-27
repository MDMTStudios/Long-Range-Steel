import test from 'node:test';
import assert from 'node:assert/strict';
import { BallisticsAdapter, DEFAULT_CONDITIONS, EYE, INCH, YARD, atZ, sightAt, type Sample } from '../src/ballistics';
import { MAPS, groundFor } from '../src/maps';
import { collide } from '../src/physics';
import { projectileFor } from '../src/effects';
import { DEFAULT_PROFILE } from '../src/profiles';
import { WindField, flagAngle, hasFlag, surpriseWind, windBearing, windConditions, windSpeed, windVector, type WindAlong } from '../src/wind';
import { integrate } from './integrator';

const near = (a: number, b: number, tolerance: number, label = '') => assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} vs ${b}, tolerance ${tolerance}`);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map(x => (x - m) ** 2))); };
const calm = { ...DEFAULT_CONDITIONS, windMph: 0, humidity: 0 }, straight = { yaw: 0, pitch: 0, elevation: 0, windage: 0 };
const adapter = async (jump = false) => { const a = new BallisticsAdapter(DEFAULT_PROFILE, { projectile: projectileFor(DEFAULT_PROFILE), ...(jump ? { effects: { spinDrift: true, aerodynamicJump: true, coriolis: true, steppedBc: true, powderTemperature: false } } : {}) }); await a.init(); return a; };
const at = (path: Sample[], yards: number) => atZ(path, -yards * YARD)!;

test('bearings: 0 downrange, 90 right, 180 toward the shooter', () => {
  for (const deg of [0, 45, 90, 180, 270, 315]) near(windBearing(windVector(7, deg)), deg, 1e-9);
  near(windVector(10, 90).right, 10, 1e-9); near(windVector(10, 180).down, -10, 1e-9); near(windSpeed(windVector(7, 200)), 7, 1e-9);
});

test('an even wind field gives the same path as the plain wind setting', async () => {
  for (const full of [false, true]) {
    const a = await adapter(full);
    for (const windDeg of [0, 90, 225]) {
      const aim = { ...straight, yaw: .15, elevation: 12 }, field = new WindField(1, 12, windDeg, 0);
      const plain = await a.trajectory({ ...calm, windMph: 12, windDeg }, aim, 1000), layered = await a.trajectory(calm, aim, 1000, 0, field.from(30));
      const p = plain.at(-1)!, q = layered.at(-1)!;
      near(q.x, p.x, .002, 'x'); near(q.y, p.y, .002, 'y'); near(q.t, p.t, 1e-4, 't');
    }
  }
});

test('halves of the range add up, and wind near the shooter matters most', async () => {
  const a = await adapter(), half = 500 * YARD;
  const drift = async (wind: WindAlong) => at(await a.trajectory(calm, straight, 1000, 0, wind), 1000).x / INCH;
  const blow = { right: 10, down: 0 }, still = { right: 0, down: 0 };
  const whole = await drift(() => blow), first = await drift(m => m < half ? blow : still), second = await drift(m => m < half ? still : blow);
  near(first + second, whole, .01 * whole, 'sum'); assert.ok(first > 1.3 * second, `near ${first}, far ${second}`);
  near(await drift(() => ({ right: -10, down: 0 })), -whole, .02 * whole, 'mirror');
});

test('independent integrator agrees when the wind changes with distance and time', async () => {
  const a = await adapter(), elevation = (a as unknown as { zero: number }).zero;
  const cases: [string, (metres: number, seconds: number) => number][] = [
    ['rising with distance', m => 15 * m / 914.4],
    ['switching direction', m => 12 * Math.cos(m / 150)],
    ['rising during the flight', (_, t) => 10 * t],
  ];
  for (const [label, mph] of cases) {
    const p = at(await a.trajectory(calm, straight, 1000, 0, (m, t) => ({ right: mph(m, t), down: 0 })), 1000);
    const ref = integrate({ elevation, feet: 3000, windRightFps: (feet, t) => mph(feet * .3048, t) * 5280 / 3600 });
    near(p.x / INCH, ref.inchesRight, .5, label); near((p.y - EYE) / INCH, ref.inchesUp, 1, label); near(p.t, ref.time, .003, label);
  }
});

test('the field has the average and variation entered, repeats by seed and changes smoothly', () => {
  const samples: { right: number; down: number }[] = [];
  for (let seed = 0; seed < 40; seed++) { const f = new WindField(seed, 10, 90, .25); for (let i = 0; i < 40; i++) for (let j = 0; j < 8; j++) samples.push(f.at(j * 300, i * 37)); }
  const across = samples.map(w => w.right), along = samples.map(w => w.down); // The wind blows right: its own direction is `right`.
  near(mean(across), 10, .25, 'mean'); near(mean(along), 0, .25, 'mean'); near(sd(across), 2.5, .2, 'variation'); near(sd(along), 2, .2, 'cross variation');
  const f = new WindField(9, 10, 90, .25);
  assert.deepEqual(f.at(400, 12.3), new WindField(9, 10, 90, .25).at(400, 12.3)); assert.notDeepEqual(f.at(400, 12.3), new WindField(10, 10, 90, .25).at(400, 12.3));
  for (let i = 0; i < 3000; i++) { const w = f.at(500, i * .02), next = f.at(500, i * .02 + .02), further = f.at(501, i * .02); assert.ok(Math.hypot(w.right - next.right, w.down - next.down) < .15 && Math.hypot(w.right - further.right, w.down - further.down) < .3); }
});

test('the meter tells about the shooter’s position, less and less about the wind far away', () => {
  const pairs = (metres: number) => { const a: number[] = [], b: number[] = []; for (let seed = 0; seed < 600; seed++) { const f = new WindField(seed, 10, 90, .25); a.push(f.reading(0, 60).right); b.push(f.at(metres, 60).right); } const x = mean(a), y = mean(b); return mean(a.map((v, i) => (v - x) * (b[i] - y))) / (sd(a) * sd(b)); };
  assert.ok(pairs(10) > .9); assert.ok(Math.abs(pairs(1800)) < .15); assert.ok(pairs(150) < pairs(10));
});

test('flags follow the 4-degrees-per-mph rule and stand at some distances only', () => {
  assert.equal(flagAngle(0), 0); assert.equal(flagAngle(5), 20); assert.equal(flagAngle(10), 40); assert.equal(flagAngle(30), 90);
  for (const n of [5, 10, 12]) { const flags = Array.from({ length: n }, (_, i) => hasFlag(i, n)).filter(Boolean).length; assert.ok(flags >= 3 && flags < n); }
});

test('an unknown wind is repeatable, 3 to 15 mph, from every direction', () => {
  assert.deepEqual(surpriseWind(5), surpriseWind(5));
  const all = Array.from({ length: 2000 }, (_, i) => surpriseWind(i));
  assert.ok(all.every(w => w.mph >= 3 && w.mph <= 15 && w.deg >= 0 && w.deg < 360)); near(mean(all.map(w => w.mph)), 9, .3); 
  for (let q = 0; q < 4; q++) near(all.filter(w => Math.floor(w.deg / 90) === q).length / 2000, .25, .04, 'quarter');
});

test('a right wind call hits angled lanes in a head or tail wind; the crosswind alone would miss', async () => {
  const engine = new BallisticsAdapter(); await engine.init(); const map = MAPS.find(m => m.id === 'canyon')!, plate = map.plates.at(-1)!;
  for (const [mph, deg] of [[15, 0], [10, 180], [12, 215]]) {
    const wind = windVector(mph, deg), real = { ...DEFAULT_CONDITIONS, windMph: mph, windDeg: deg };
    const shoot = async (called: { right: number; down: number }) => { const g = await engine.guidance({ ...real, ...windConditions(called) }, plate); return collide(await engine.trajectory(real, { ...sightAt(plate), elevation: g.elevation, windage: g.windage }, map.depth), map.plates, groundFor(map)); };
    const hit = await shoot(wind); assert.equal(hit.plate?.id, plate.id, `${mph} mph toward ${deg}`); near(hit.point.x, plate.x, .01); near(hit.point.y, plate.y, .01);
    assert.notEqual((await shoot({ ...wind, down: 0 })).plate?.id, plate.id, 'without the part along the range');
  }
});
