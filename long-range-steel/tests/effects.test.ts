import { test } from 'node:test';
import { DragTables } from 'js-ballistics';
import assert from 'node:assert/strict';
import { BallisticsAdapter, DEFAULT_CONDITIONS, EYE, INCH, YARD, atZ, sightAt, type Sample } from '../src/ballistics.ts';
import { NO_EFFECTS, aerodynamicJumpMoa, millerStability, muzzleVelocityFps, projectileFor, type BallisticOptions, type Effects } from '../src/effects.ts';
import { CARTRIDGES, DEFAULT_PROFILE } from '../src/profiles.ts';
import { MAPS, groundFor } from '../src/maps.ts';
import { collide } from '../src/physics.ts';
import { integrate } from './integrator.ts';

const near = (a: number, b: number, tol: number, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b}, tolerance ${tol}`);
const calm = { ...DEFAULT_CONDITIONS, windMph: 0, humidity: 0 };
const straight = { yaw: 0, pitch: 0, elevation: 0, windage: 0 };
const projectile = projectileFor(DEFAULT_PROFILE)!;
const at = (path: Sample[], yards: number) => atZ(path, -yards * YARD)!;
async function rifle(effects: Partial<Effects> = {}, extra: Partial<BallisticOptions> = {}, profile = DEFAULT_PROFILE) {
  const adapter = new BallisticsAdapter(profile, { projectile: projectileFor(profile), effects: { ...NO_EFFECTS, ...effects }, ...extra });
  await adapter.init();
  return adapter;
}

test('independent integrator agrees with the solver on drop, time, wind and Coriolis at 1,000 yd', async () => {
  const elevation = (a: BallisticsAdapter) => (a as unknown as { zero: number }).zero;
  const plain = await rifle(), feet = 3000;
  const check = (path: Sample[], ref: ReturnType<typeof integrate>, label: string) => {
    const p = at(path, 1000);
    near(p.t, ref.time, 0.003, label + ' time s');
    near((p.y - EYE) / INCH, ref.inchesUp, 1, label + ' height in');
    near(p.x / INCH, ref.inchesRight, 0.3, label + ' lateral in');
  };
  check(await plain.trajectory(calm, straight, 1000), integrate({ elevation: elevation(plain), feet }), 'calm');
  check(await plain.trajectory({ ...calm, windMph: 10 }, straight, 1000), integrate({ elevation: elevation(plain), feet, windRightFps: 14.6667 }), 'wind');
  for (const [latitudeDeg, bearingDeg] of [[45, 0], [45, 90], [45, 270], [-45, 0], [0, 90]]) {
    const spinning = await rifle({ coriolis: true }, { site: { latitudeDeg, bearingDeg } });
    const path = await spinning.trajectory(calm, straight, 1000);
    const still = integrate({ elevation: elevation(spinning), feet }), ref = integrate({ elevation: elevation(spinning), feet, latitudeDeg, bearingDeg });
    check(path, ref, `lat ${latitudeDeg} bearing ${bearingDeg}`);
    // The effect alone, with the shared drag-model difference removed.
    const base = at(await plain.trajectory(calm, straight, 1000), 1000), p = at(path, 1000);
    near((p.y - base.y) / INCH, ref.inchesUp - still.inchesUp, 0.05, 'Eötvös in');
    near((p.x - base.x) / INCH, ref.inchesRight - still.inchesRight, 0.05, 'Coriolis drift in');
  }
});

test('Miller stability reproduces the published .30-06 180 gr worked example', () => {
  const bullet = { weightGrains: 180, diameterInches: 0.308, lengthInches: 1.18, twistInches: 12.09 };
  near(millerStability(bullet, 2800), 2, 0.01);
  assert.ok(millerStability(bullet, 2800, 35, 850) > millerStability(bullet, 2800), 'thin air is more stable');
});

test('spin drift equals the Litz formula past the zero, reverses with twist and is sighted out at the zero', async () => {
  const off = await (await rifle()).trajectory(calm, straight, 1000);
  const right = await (await rifle({ spinDrift: true })).trajectory(calm, straight, 1000);
  const left = await (await rifle({ spinDrift: true }, { projectile: { ...projectile, twistInches: -10 } })).trajectory(calm, straight, 1000);
  const sg = millerStability({ ...DEFAULT_PROFILE, ...projectile }, DEFAULT_PROFILE.fps);
  const litz = (t: number) => 1.25 * (sg + 1.2) * t ** 1.83;
  near(at(right, 100).x / INCH, 0, 0.002, 'sighted in');
  for (const yards of [500, 1000]) {
    const p = at(right, yards);
    near(p.x / INCH, litz(p.t) - litz(at(right, 100).t) * yards / 100, 0.02, `${yards} yd`);
    near(at(left, yards).x, -p.x, 1e-6, 'left-hand twist');
    near(p.y, at(off, yards).y, 1e-6, 'height unchanged');
  }
});

test('aerodynamic jump: published regression value, direction, and angular size on the range', async () => {
  near(aerodynamicJumpMoa(1.75, 4, -10, true), 0.399, 1e-9, 'wind from the right, right twist: up');
  near(aerodynamicJumpMoa(1.75, 4, 10, true), -0.399, 1e-9);
  near(aerodynamicJumpMoa(1.75, 4, -10, false), -0.399, 1e-9);
  const off = await rifle(), on = await rifle({ aerodynamicJump: true });
  const sg = millerStability({ ...DEFAULT_PROFILE, ...projectile }, DEFAULT_PROFILE.fps);
  for (const windDeg of [90, 270]) {
    const c = { ...calm, windMph: 10, windDeg };
    const change = at(await on.trajectory(c, straight, 1000), 500).y - at(await off.trajectory(c, straight, 1000), 500).y;
    const moa = aerodynamicJumpMoa(sg, projectile.lengthInches / DEFAULT_PROFILE.diameterInches, windDeg === 90 ? 10 : -10, true);
    near(change / INCH, moa * 1.0472 * 5, 0.02, `wind ${windDeg}`);
  }
  const head = { ...calm, windMph: 10, windDeg: 180 };
  near(at(await on.trajectory(head, straight, 1000), 500).y, at(await off.trajectory(head, straight, 1000), 500).y, 1e-9, 'no crosswind, no jump');
});

test('stepped BC: equal steps reproduce the constant BC; published steps slow the bullet; shared tables stay intact', async () => {
  const before = JSON.stringify(DragTables.G7);
  const flat = { ...projectile, bcByMach: [{ mach: 2.25, bc: 0.263 }, { mach: 1.75, bc: 0.263 }] };
  const constant = at(await (await rifle()).trajectory(calm, straight, 1000), 1000);
  const same = at(await (await rifle({ steppedBc: true }, { projectile: flat })).trajectory(calm, straight, 1000), 1000);
  near(same.y, constant.y, 1e-4); near(same.velocity, constant.velocity, 1e-3);
  const stepped = at(await (await rifle({ steppedBc: true })).trajectory(calm, straight, 1000), 1000);
  const lowest = at(await (await rifle({}, {}, { ...DEFAULT_PROFILE, bc: 0.251 })).trajectory(calm, straight, 1000), 1000);
  assert.ok(stepped.velocity < constant.velocity && stepped.velocity > lowest.velocity, 'between the highest and lowest published BC');
  assert.equal(JSON.stringify(DragTables.G7), before);
});

test('powder temperature changes muzzle velocity by exactly the entered rate', async () => {
  assert.equal(muzzleVelocityFps(2700, 35, 2), 2740);
  const adapter = await rifle({ powderTemperature: true }, { powderFpsPerC: 2 });
  for (const [tempC, fps] of [[15, 2700], [35, 2740], [-5, 2660]])
    near((await adapter.trajectory({ ...calm, tempC }, straight, 100))[0].velocity / 0.3048, fps, 0.01);
});

test('cant rolls both turrets: elevation leans into windage, windage leans out of elevation', async () => {
  const adapter = await rifle(), cantDeg = 5, roll = cantDeg * Math.PI / 180, d = 500 * YARD;
  const hit = async (aim: object) => at(await adapter.trajectory(calm, { ...straight, ...aim }, 500), 500);
  const level = await hit({}), canted = await hit({ cantDeg }), up = await hit({ cantDeg, elevation: 10 }), right = await hit({ cantDeg, windage: 10 });
  assert.ok(canted.x > level.x, 'clockwise cant sends an elevated barrel right');
  near((up.x - canted.x) / d, 0.01 * Math.sin(roll), 5e-6); near((up.y - canted.y) / d, 0.01 * Math.cos(roll), 3e-5);
  near((right.x - canted.x) / d, 0.01 * Math.cos(roll), 5e-6); near((right.y - canted.y) / d, -0.01 * Math.sin(roll), 5e-6);
});

test('custom bullets: no invented projectile data, and a custom BC is never replaced', () => {
  assert.equal(projectileFor({ ...DEFAULT_PROFILE, weightGrains: 175 }), undefined);
  assert.equal(projectileFor({ ...DEFAULT_PROFILE, bc: 0.27 })!.bcByMach, undefined);
  for (const c of CARTRIDGES) assert.equal(projectileFor(c.profile)!.bcByMach![0].bc, c.profile.bc);
});

test('all effects on: guidance still hits every plate of every range with 0.1 mil turrets', async () => {
  const all: Effects = { spinDrift: true, aerodynamicJump: true, coriolis: true, steppedBc: true, powderTemperature: true };
  const adapter = await rifle(all, { powderFpsPerC: 1, site: { latitudeDeg: 45, bearingDeg: 90 } }, CARTRIDGES[2].profile);
  for (const map of MAPS) for (const p of map.plates) {
    const g = await adapter.guidance(DEFAULT_CONDITIONS, p), round = (v: number) => Math.round(v * 10) / 10;
    const path = await adapter.trajectory(DEFAULT_CONDITIONS, { ...sightAt(p), elevation: round(g.elevation), windage: round(g.windage) }, map.depth);
    assert.equal(collide(path, map.plates, groundFor(map)).plate?.id, p.id, `${map.id} ${p.yards} yd`);
  }
});

test('guidance reaches angled lanes in the strongest wind the menu allows, from either side', async () => {
  for (const c of CARTRIDGES) {
    const adapter = await rifle({}, {}, c.profile);
    for (const windDeg of [90, 270]) for (const map of MAPS) for (const p of [map.plates[0], map.plates.at(-1)!]) {
      const conditions = { ...DEFAULT_CONDITIONS, windMph: 20, windDeg }, g = await adapter.guidance(conditions, p);
      const hit = atZ(await adapter.trajectory(conditions, { ...sightAt(p), ...g }, map.depth), p.z)!;
      near(Math.hypot(hit.x - p.x, hit.y - p.y), 0, 0.02, `${c.id} ${map.id} ${p.yards}`);
    }
  }
});
