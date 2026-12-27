// Dead Air: the ride's rules, and a bullet fired from a moving cabin at a walking man.
// Needs the campaign's files in public/campaign (not in a public clone until they are released).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { BallisticsAdapter, DEFAULT_CONDITIONS, atZ, type Aim } from '../src/ballistics';
import { DEFAULT_OPTIONS } from '../src/effects';
import { validateProfile } from '../src/profiles';
import { MISSION_PROFILE as DEFAULT_PROFILE, POWER, reticleMarks, scopeField, scopeZoom } from '../src/mission/rifle';
import { scopeFov } from '../src/ballistics';
import { makeRide, type Level } from '../src/mission/ride';
import { BODY, bodyHit, cabinEye, cabinVelocity, feetAt, flight, leadAim, motionAt, passes, positionAt, segmentDistance, trackVelocity, type World } from '../src/mission/shot';

const folder = new URL('../public/campaign/dead-air/', import.meta.url), have = existsSync(folder);
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, folder), 'utf8'));
const level = have ? read<Level>('m01.json') : undefined!, world = have ? read<World>('m01_world.json') : undefined!;
const fresh = () => makeRide(level), calm = { ...DEFAULT_CONDITIONS, windMph: 0 };
const skip = have ? false : 'the campaign files are not here';

test('ride rules: windows, one shot each, misses, dropped frames, win and fail', { skip }, () => {
  assert.equal(level.durationMs, 180000); assert.equal(level.events.length, 8); assert.equal(level.events.filter(e => e.primary).length, 1);
  let t = 0, r = fresh();
  for (const e of level.events) {
    assert.ok(e.cueMs >= t && e.cueMs === e.startMs - 2000 && e.startMs < e.endMs && e.endMs <= level.durationMs);
    assert.equal(fresh().advance(e.cueMs).cue, e.id);
    assert.equal(fresh().advance(e.startMs - 1).active, null);
    assert.equal(fresh().advance(e.startMs).active, e.id);
    assert.equal(fresh().advance(e.endMs - 1).active, e.id);
    assert.equal(fresh().fire(e.endMs, e.id).results[e.id], 'expired');
    assert.equal(r.fire(e.startMs, e.id).results[e.id], 'hit');
    assert.equal(r.fire(e.startMs + 1, null).results[e.id], 'hit', 'a second shot changes nothing');
    t = e.endMs;
  }
  assert.equal(r.advance(180000).status, 'won'); assert.equal(r.state().optionalHits, 7);
  r = fresh(); r.fire(12000, null); assert.equal(r.fire(12025, 'S1').results.S1, 'miss', 'no second chance');
  assert.equal(r.fire(175000, 'P1').status, 'riding'); assert.equal(r.advance(180000).status, 'won'); assert.equal(r.state().optionalHits, 0);
  assert.equal(fresh().fire(175001, null).status, 'failed', 'a miss at the captain fails at once');
  assert.equal(fresh().fire(100000, null).status, 'riding', 'a shot at nobody changes nothing');
  assert.equal(fresh().advance(177999).status, 'riding'); assert.equal(fresh().advance(178000).status, 'failed');
  assert.equal(fresh().advance(999999).elapsed, 178000); assert.equal(fresh().state().elapsed, 0);
  assert.throws(() => { const x = fresh(); x.advance(5000); x.advance(4000); });
  // A man hit before his window counts; after it, the chance is already gone.
  r = fresh(); assert.equal(r.strike(5000, 'S1').results.S1, 'hit'); assert.equal(r.advance(16000).results.S1, 'hit'); assert.equal(r.state().optionalHits, 1);
  assert.equal(r.strike(40000, 'S2').results.S2, 'expired'); assert.equal(r.strike(41000, 'nobody').status, 'riding');
  r = fresh(); assert.equal(r.strike(170000, 'P1').status, 'riding'); assert.equal(r.advance(180000).status, 'won');
  r = fresh(); r.fire(13000, null); assert.equal(r.strike(14000, 'S1').results.S1, 'miss', 'only the first shot counts');
  assert.equal(fresh().strike(178500, 'P1').status, 'failed');
});

test('every man is somewhere for the whole ride, and moves like a man', { skip }, () => {
  for (const k of world.tracks) {
    assert.ok(k.path && k.path[0].atMs === 0 && k.path.at(-1)!.atMs >= world.durationMs, `${k.id} has a route for the whole ride`);
    for (let i = 1; i < k.path.length; i++) assert.ok(k.path[i].atMs >= k.path[i - 1].atMs);
    // In his window the route is the level's own line.
    for (const f of [0, .3, .999]) { const ms = k.startMs + (k.endMs - k.startMs) * f, a = positionAt(k, ms), b = feetAt(k, ms); assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .02, `${k.id} at ${f}`); }
    // No jumps: never faster than a sprint on foot, or than his boat or cable car.
    const limit = k.prop ? 4 : 6.2;
    for (let ms = 0; ms < world.durationMs; ms += 250) { const a = positionAt(k, ms), b = positionAt(k, ms + 250), speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / .25; assert.ok(speed <= limit, `${k.id} at ${ms} ms: ${speed} m/s`); }
    assert.ok(Number.isFinite(motionAt(k, 1000).yawRad));
  }
  // The patrol boat is far out: about 180 m when its gunner's window opens.
  const boat = world.tracks.find(k => k.id === 'S3')!, eye = cabinEye(world, boat.startMs), p = positionAt(boat, boat.startMs), range = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
  assert.ok(range > 175 && range < 195, `boat at ${range} m`);
});

test('the scene data agrees with the rules', { skip }, () => {
  assert.deepEqual(cabinVelocity(world), { x: 3, y: .3, z: 0 }); assert.deepEqual(cabinEye(world, 90000), { x: 270, y: 43, z: 0 });
  for (const e of level.events) {
    const k = world.tracks.find(t => t.id === e.id)!; assert.equal(k.startMs, e.startMs); assert.equal(k.endMs, e.endMs);
    const v = trackVelocity(k), speed = Math.hypot(v.x, v.y, v.z); assert.ok(speed > .5 && speed < 6.1, `${e.id} moves like a person or a vehicle: ${speed}`);
    const eye = cabinEye(world, (k.startMs + k.endMs) / 2), f = feetAt(k, (k.startMs + k.endMs) / 2); assert.ok(Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z) < 200);
  }
});

test('segment distance', () => {
  const p = (x: number, y: number, z: number) => ({ x, y, z });
  assert.equal(segmentDistance(p(0, 0, 0), p(2, 0, 0), p(1, -1, 3), p(1, 1, 3)).distance, 3);
  assert.ok(Math.abs(segmentDistance(p(0, 0, 0), p(1, 0, 0), p(3, 4, 0), p(3, 9, 0)).distance - Math.hypot(2, 4)) < 1e-12);
  assert.equal(segmentDistance(p(0, 0, 0), p(4, 0, 0), p(1, 0, -1), p(1, 0, 1)).s, .25);
});

// With spin drift off, nothing but the cabin moves the bullet sideways.
const adapter = new BallisticsAdapter(DEFAULT_PROFILE, { ...DEFAULT_OPTIONS, effects: { ...DEFAULT_OPTIONS.effects, spinDrift: false, coriolis: false } });
const straight: Aim = { yaw: 0, pitch: 0, elevation: 0, windage: 0 };

test('a bullet from the moving cabin keeps the cabin\'s sideways speed, less drag', { skip }, async () => {
  await adapter.init();
  // Reference: drag acts along the bullet's velocity through the air, so seen from the ground the bullet keeps its
  // direction: sideways travel = distance x cabin speed / muzzle velocity. Carrying it at full speed for the whole flight would be more.
  const v0 = DEFAULT_PROFILE.fps * .3048, still = await adapter.trajectory(calm, straight, 320);
  const moving = await flight(adapter, calm, straight, world, 60000), eye = cabinEye(world, 60000);
  for (const metres of [15, 50, 90, 180, 300]) {
    const a = atZ(still, -metres)!, b = atZ(moving, -metres)!, expected = metres * 3 / v0;
    assert.ok(Math.abs(b.x - eye.x - a.x - expected) < .0015, `${metres} m: ${b.x - eye.x - a.x} against ${expected}`);
    assert.ok(b.x - eye.x - a.x < 3 * b.t, 'less than the cabin itself travels');
    assert.ok(Math.abs(b.y - (eye.y - 1.6) - a.y - metres * .3 / v0) < .002, 'the climb is carried too');
  }
});

test('leading: the needed lead is the man\'s speed less the cabin\'s; the solved aim hits everyone', { skip }, async () => {
  await adapter.init();
  for (const k of world.tracks) {
    const at = (k.startMs + k.endMs) / 2, eye = cabinEye(world, at), fly = (aim: Aim) => flight(adapter, calm, aim, world, at);
    const f = feetAt(k, at), height = BODY.height * .62, range = Math.hypot(f.x - eye.x, f.z - eye.z);
    // Aimed straight at him: the miss is the difference of the two speeds across the line of sight, times the flight.
    const direct: Aim = { yaw: Math.atan2(f.x - eye.x, -(f.z - eye.z)), pitch: Math.atan2(f.y + height - eye.y, range), elevation: 0, windage: 0 };
    const miss = passes(await fly(direct), k, at, eye, height), v = trackVelocity(k), across = (u: { x: number; z: number }) => u.x * Math.cos(direct.yaw) + u.z * Math.sin(direct.yaw);
    // Of the cabin's speed the bullet keeps distance / muzzle velocity (the lag rule); the man walks for the whole flight.
    const g = feetAt(k, at + miss.t * 1000), far = Math.hypot(g.x - eye.x, g.y + height - eye.y, g.z - eye.z), v0 = DEFAULT_PROFILE.fps * .3048;
    const expected = across({ x: 3, z: 0 }) * far / v0 - across(v) * miss.t;
    assert.ok(Math.abs(miss.right - expected) < .006 + Math.abs(expected) * .02, `${k.id}: ${miss.right} against ${expected}`);
    const aim = await leadAim(fly, k, at, eye), hit = bodyHit(await fly(aim), k, at);
    assert.ok(hit, `${k.id} is hit`); const h = feetAt(k, at + hit.t * 1000); assert.ok(Math.abs(hit.y - h.y - height) < .08, `${k.id} in the chest`);
    if (Math.abs(expected) > BODY.radius + .03) assert.equal(bodyHit(await fly(direct), k, at), undefined, `${k.id}: without lead, a miss`);
  }
});

test('a bullet that arrives after he is gone, or after a wall, hits nobody', { skip }, async () => {
  await adapter.init();
  const k = world.tracks[2], at = k.endMs - 40, eye = cabinEye(world, at), fly = (aim: Aim) => flight(adapter, calm, aim, world, at);
  const path = await fly(await leadAim(fly, k, at, eye)), free = bodyHit(path, k, at, Infinity, Infinity)!;
  assert.ok(free.t > .05, 'the flight takes longer than the time left'); assert.equal(bodyHit(path, k, at, Infinity, k.endMs), undefined);
  assert.equal(bodyHit(path, k, at, free.t - .01, Infinity), undefined);
});

test('the issued rifle and its 1-8x scope', async () => {
  assert.deepEqual(validateProfile(DEFAULT_PROFILE), []); assert.equal(DEFAULT_PROFILE.fps, 2550); assert.equal(DEFAULT_PROFILE.weightGrains, 77); assert.equal(DEFAULT_PROFILE.diameterInches, .224);
  // Trijicon Credo 1-8x28: 105.8 ft at 1x and 13.2 ft at 8x, at 100 yards.
  const feet = (power: number) => 600 * Math.tan(scopeField(power) / 2);
  assert.ok(Math.abs(feet(1) - 105.8) < 1e-9); assert.ok(Math.abs(feet(8) - 13.2) < 1e-9); assert.ok(feet(4) < feet(1) / 3 && feet(4) > feet(8) * 1.9); assert.deepEqual([...POWER], [1, 8]);
  // The eyepiece circle shows exactly that field.
  for (const power of [1, 3, 8]) for (const fill of [.6, .94]) assert.ok(Math.abs(Math.tan(scopeFov(scopeZoom(power, fill)) / 2) * fill - Math.tan(scopeField(power) / 2)) < 1e-12);
  assert.ok(reticleMarks().some(m => m.kind === 'dot' && m.x === 0 && m.y === 0));
  // Sighted in at 100 yards: on the line of sight there, 2.6 in low at the muzzle, and within 4 cm of it from 14 to 89 m.
  await adapter.init(); const path = await adapter.trajectory(calm, straight, 150), at = (m: number) => atZ(path, -m)!.y - 1.6;
  assert.ok(Math.abs(at(91.44)) < .002, `zero: ${at(91.44)}`); assert.ok(Math.abs(path[0].y - 1.6 + 2.6 * .0254) < 1e-6);
  for (const m of [14, 40, 89]) assert.ok(at(m) < .002 && at(m) > -.06, `${m} m: ${at(m)}`);
  // And at the boat's 180 m it is about 8 cm low: a hold of half a mil.
  const far = await adapter.trajectory(calm, straight, 250), low = atZ(far, -180)!.y - 1.6; assert.ok(low < -.05 && low > -.13, `180 m: ${low}`);
  assert.ok(Math.abs(path[0].velocity - 2550 * .3048) < .5);
});
