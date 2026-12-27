import test from 'node:test';
import assert from 'node:assert/strict';
import { DragTables } from 'js-ballistics';
import { BallisticsAdapter, DEFAULT_CONDITIONS, YARD, atZ, type Sample } from '../src/ballistics';
import { dragErrors, dragTable, dragText, parseDrag, sectionalDensity } from '../src/drag';
import { projectileFor } from '../src/effects';
import { DEFAULT_LOADOUT, DEFAULT_PROFILE, copyLoadout, loadEquipment, rifleName, validateProfile, type BallisticProfile } from '../src/profiles';
import { integrate } from './integrator';

const near = (a: number, b: number, tolerance: number, label = '') => assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} vs ${b}, tolerance ${tolerance}`);
const calm = { ...DEFAULT_CONDITIONS, windMph: 0, humidity: 0 }, straight = { yaw: 0, pitch: 0, elevation: 0, windage: 0 };
const density = sectionalDensity(168, .308), own = (table: 'G1' | 'G7', form: number): BallisticProfile => ({ ...DEFAULT_PROFILE, dragModel: 'custom', drag: DragTables[table].map(p => ({ mach: p.Mach, cd: p.CD * form })) });
const fly = async (p: BallisticProfile, wind = 0) => { const a = new BallisticsAdapter(p); await a.init(); return a.trajectory({ ...calm, windMph: wind }, straight, 1600); };
const at = (path: Sample[], yards: number) => atZ(path, -yards * YARD)!;

test('sectional density matches the published .253 of a 168 gr .308 bullet', () => near(density, .253, .0005));
test('a drag curve scaled from G7 by the form factor flies exactly like the G7 BC', async () => {
  // BC = sectional density / form factor, by definition.
  const byBc = await fly(DEFAULT_PROFILE, 10), byCurve = await fly(own('G7', density / DEFAULT_PROFILE.bc), 10);
  for (const yards of [100, 500, 1000, 1500]) { const a = at(byBc, yards), b = at(byCurve, yards); near(a.y, b.y, .001, `drop ${yards}`); near(a.x, b.x, .001, `drift ${yards}`); near(a.t, b.t, 1e-5, `time ${yards}`); }
});
test('a different curve agrees with the second integrator', async () => {
  const p = own('G1', .55), path = await fly(p, 10), first = path[0], elevation = Math.atan2(path[1].y - first.y, first.z - path[1].z);
  for (const yards of [300, 700, 1000]) {
    const mine = at(path, yards), ref = integrate({ elevation, feet: yards * 3, windRightFps: 14.6667, bc: density, table: dragTable(p.drag!) });
    near((mine.y - 1.6) / .0254, ref.inchesUp, .1 + yards * .0006, `drop ${yards}`); near(mine.x / .0254, ref.inchesRight, .1, `drift ${yards}`); near(mine.t, ref.time, .0005, `time ${yards}`);
  }
});
test('weight matters with an own curve and not with a BC', async () => {
  const curve = own('G7', 1), light = at(await fly({ ...curve, weightGrains: 140 }), 1000), heavy = at(await fly({ ...curve, weightGrains: 190 }), 1000); assert.ok(heavy.t < light.t - .05);
  near(at(await fly({ ...DEFAULT_PROFILE, weightGrains: 140 }), 1000).t, at(await fly({ ...DEFAULT_PROFILE, weightGrains: 190 }), 1000).t, 1e-9);
});
test('drag text: separators, headings and either column order', () => {
  const expected = [[0, .23], [.8, .23], [1, .38], [1.5, .34], [3, .24]].map(([mach, cd]) => ({ mach, cd })), rows = expected.map(p => [p.mach, p.cd]);
  for (const between of [' ', '\t', ', ', ';']) assert.deepEqual(parseDrag('Mach Cd\r\n' + rows.map(r => r.join(between)).join('\r\n') + '\r\n\r\n'), expected);
  // Lapua files have a heading with the bullet, then Cd before Mach.
  assert.deepEqual(parseDrag('CFM, Bullet, 0.01089, 0.00782, 0.0315\n' + rows.map(([m, c]) => `${c} ${m}`).join('\n')), expected);
  assert.deepEqual(parseDrag(dragText(expected)), expected);
});
test('drag curves that cannot be right are refused', () => {
  const good = [[0, .23], [.8, .23], [1, .38], [1.5, .34], [3, .24]].map(([mach, cd]) => ({ mach, cd })), changed = (i: number, p: object) => good.map((q, k) => k === i ? { ...q, ...p } : q);
  assert.deepEqual(dragErrors(good), []);
  for (const bad of [null, 'x', [], good.slice(0, 4), changed(2, { mach: .7 }), changed(2, { mach: .8 }), changed(1, { cd: 0 }), changed(1, { cd: NaN }), changed(4, { mach: 40 }), changed(1, { cd: '0.2' }), good.map(p => ({ ...p, mach: p.mach + 1 }))]) assert.equal(dragErrors(bad).length, 1, JSON.stringify(bad));
  assert.match(dragErrors(good, 3600)[0], /must reach Mach 3\.22/); assert.throws(() => parseDrag('hello'), /No drag points/);
  assert.match(validateProfile({ ...DEFAULT_PROFILE, dragModel: 'custom' })[0], /needs 5/); assert.match(validateProfile({ ...DEFAULT_PROFILE, dragModel: 'custom', drag: good, diameterInches: .1 })[0], /do not belong/);
});
test('own length and twist switch on spin effects; nonsense is refused', () => {
  const bullet = { ...DEFAULT_PROFILE, weightGrains: 175 }; assert.equal(projectileFor(bullet), undefined); assert.equal(projectileFor({ ...bullet, twistInches: 10 }), undefined);
  assert.deepEqual(projectileFor({ ...bullet, twistInches: -9, lengthInches: 1.3 }), { lengthInches: 1.3, twistInches: -9, bcByMach: undefined });
  assert.equal(projectileFor({ ...DEFAULT_PROFILE, twistInches: 12 })!.twistInches, 12); assert.equal(projectileFor({ ...DEFAULT_PROFILE, twistInches: 12 })!.bcByMach!.length, 3);
  assert.deepEqual(validateProfile({ ...bullet, twistInches: -9, lengthInches: 1.3 }), []); assert.equal(validateProfile({ ...bullet, twistInches: 0 }).length, 1); assert.equal(validateProfile({ ...bullet, lengthInches: NaN }).length, 1);
});
test('an own rifle survives saving, copies share nothing, and older saved setups still load', () => {
  const mine = { ...DEFAULT_LOADOUT, rifleId: 'own', rifleName: 'Old Faithful', profile: { ...own('G7', 1), twistInches: 9, lengthInches: 1.3 } };
  const load = (active: unknown) => loadEquipment({ getItem: () => JSON.stringify({ active, saved: [active] }) }), back = load(mine);
  assert.deepEqual(back.active, mine); assert.deepEqual(back.saved, [mine]); assert.equal(rifleName(back.active), 'Old Faithful');
  const copy = copyLoadout(mine); copy.profile.drag![0].cd = 1; assert.notEqual(mine.profile.drag![0].cd, 1);
  const old = { rifleId: 'heavy-magnum', reticle: 'mil-dot', profile: { name: 'Before', fps: 2800, diameterInches: .308, weightGrains: 180, bc: .5, dragModel: 'G1', sightInches: 1.5, zeroYards: 100 } };
  assert.deepEqual(load(old).active, old); assert.deepEqual(load({ ...mine, profile: { ...mine.profile, drag: [{ mach: 1 }] } }).active, DEFAULT_LOADOUT);
});
