// Dead Air: the ride's rules, and a bullet fired from a moving cabin at a walking man.
// Needs the campaign's files in public/campaign (not in a public clone until they are released).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { BallisticsAdapter, DEFAULT_CONDITIONS, atZ, type Aim } from '../src/ballistics';
import { DEFAULT_OPTIONS } from '../src/effects';
import { DEFAULT_PROFILE } from '../src/profiles';
import { makeRide, type Level } from '../src/mission/ride';
import { BODY, bodyHit, cabinEye, cabinVelocity, feetAt, flight, leadAim, passes, segmentDistance, trackVelocity, type World } from '../src/mission/shot';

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
});

test('the scene data agrees with the rules', { skip }, () => {
  assert.deepEqual(cabinVelocity(world), { x: 3, y: .3, z: 0 }); assert.deepEqual(cabinEye(world, 90000), { x: 270, y: 43, z: 0 });
  for (const e of level.events) {
    const k = world.tracks.find(t => t.id === e.id)!; assert.equal(k.startMs, e.startMs); assert.equal(k.endMs, e.endMs);
    const v = trackVelocity(k), speed = Math.hypot(v.x, v.y, v.z); assert.ok(speed > .5 && speed < 6.1, `${e.id} moves like a person or a vehicle: ${speed}`);
    const eye = cabinEye(world, (k.startMs + k.endMs) / 2), f = feetAt(k, (k.startMs + k.endMs) / 2); assert.ok(Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z) < 100);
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
  for (const metres of [15, 50, 90, 300]) {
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
    // The bullet keeps the share of the cabin's speed that its slowing leaves it: the mean of 1 and the remaining velocity is close enough over 0.1 s.
    const expected = (across({ x: 3, z: 0 }) - across(v)) * miss.t;
    assert.ok(Math.abs(miss.right - expected) < .012 + Math.abs(expected) * .04, `${k.id}: ${miss.right} against ${expected}`);
    const aim = await leadAim(fly, k, at, eye), hit = bodyHit(await fly(aim), k, at);
    assert.ok(hit, `${k.id} is hit`); const g = feetAt(k, at + hit.t * 1000); assert.ok(Math.abs(hit.y - g.y - height) < .08, `${k.id} in the chest`);
    if (Math.abs(expected) > BODY.radius + .03) assert.equal(bodyHit(await fly(direct), k, at), undefined, `${k.id}: without lead, a miss`);
  }
});

test('a bullet that arrives after he is gone, or after a wall, hits nobody', { skip }, async () => {
  await adapter.init();
  const k = world.tracks[2], at = k.endMs - 40, eye = cabinEye(world, at), fly = (aim: Aim) => flight(adapter, calm, aim, world, at);
  const path = await fly(await leadAim(fly, k, at, eye)), free = bodyHit(path, k, at, Infinity, Infinity)!;
  assert.ok(free.t > .05, 'the flight takes longer than the time left'); assert.equal(bodyHit(path, k, at), undefined);
  assert.equal(bodyHit(path, k, at, free.t - .01, Infinity), undefined);
});
