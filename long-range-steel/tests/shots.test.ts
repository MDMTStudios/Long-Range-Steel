import test from 'node:test';
import assert from 'node:assert/strict';
import { BallisticsAdapter, DEFAULT_CONDITIONS, PLATES, atZ, sightAt } from '../src/ballistics';
import { DEFAULT_SPREAD, drawShot } from '../src/dispersion';
import { DEFAULT_LOADOUT } from '../src/profiles';
import { WindField } from '../src/wind';
import { breakdown, flyShot, heldAim, type ShotRecord } from '../src/shots';

const plate = PLATES[4], distance = Math.hypot(plate.x, plate.z);
async function record(changes: Partial<ShotRecord> = {}): Promise<ShotRecord> {
  const adapter = new BallisticsAdapter(); await adapter.init();
  const s = await adapter.guidance(DEFAULT_CONDITIONS, plate);
  return { number: 1, adapter, conditions: { ...DEFAULT_CONDITIONS }, aim: { ...sightAt(plate), elevation: s.elevation, windage: s.windage }, hold: { yaw: 5e-5, pitch: -8e-5 }, draw: drawShot(1, 1, DEFAULT_SPREAD), selected: 4, loadout: DEFAULT_LOADOUT, ...changes };
}
test('a recorded shot flies exactly the same path again', async () => {
  const r = await record(); assert.deepEqual(await flyShot(r), await flyShot(structuredCloneRecord(r)));
});
const structuredCloneRecord = (r: ShotRecord): ShotRecord => ({ ...r, aim: { ...r.aim }, hold: { ...r.hold }, draw: { ...r.draw }, conditions: { ...r.conditions } });

test('the parts of a miss add up to where the bullet went', async () => {
  const r = await record({ aim: { ...(await record()).aim, windage: 0 } }), b = (await breakdown(r))!, hit = atZ(await flyShot(r), plate.z)!;
  for (const k of ['x', 'y'] as const) {
    assert.ok(Math.abs(b.aim[k] + b.wind[k] + b.hold[k] + b.rifle[k] + b.velocity[k] - b.total[k]) < 1e-9);
    assert.ok(Math.abs(b.total[k] - (hit[k] - plate[k])) < 1e-6);
  }
  assert.ok(b.aim.x > .5, 'undialled wind shows as the shooter’s part');
});
test('each cause is measured on its own', async () => {
  const none = { yaw: 0, pitch: 0 };
  const hold = (await breakdown(await record({ hold: { yaw: 1e-4, pitch: 0 }, draw: { fps: 0, yaw: 0, pitch: 0 } })))!;
  assert.ok(Math.abs(hold.hold.x - 1e-4 * distance / Math.cos(sightAt(plate).yaw)) < 2e-3, '0.1 mil at 1,000 yd is 9.1 cm');
  assert.ok(Math.hypot(hold.aim.x, hold.aim.y) < .02 && hold.rifle.x === 0 && hold.velocity.y === 0);
  const fast = (await breakdown(await record({ hold: none, draw: { fps: 20, yaw: 0, pitch: 0 } })))!;
  assert.ok(fast.velocity.y > .05 && Math.abs(fast.velocity.x) < fast.velocity.y);
  assert.ok(Math.hypot(fast.hold.x, fast.hold.y, fast.rifle.x, fast.rifle.y) === 0);
});
test('the replay view shows the reticle where it was, without the bullet’s own scatter', async () => {
  const r = await record(), a = heldAim(r);
  assert.equal(a.yaw, r.aim.yaw + r.hold.yaw); assert.equal(a.pitch, r.aim.pitch + r.hold.pitch); assert.equal(a.elevation, r.aim.elevation);
});
test('a wrong wind call shows as misjudged wind, not as bad aim', async () => {
  const called = { windMph: 5, windDeg: 90 }, still = { hold: { yaw: 0, pitch: 0 }, draw: { fps: 0, yaw: 0, pitch: 0 } };
  // Dialled for the 5 mph in DEFAULT_CONDITIONS while 10 mph blew.
  const wrong = (await breakdown(await record({ ...still, called, conditions: { ...DEFAULT_CONDITIONS, windMph: 10 }, wind: { field: new WindField(1, 10, 90, 0), at: 5 } })))!;
  assert.ok(Math.hypot(wrong.aim.x, wrong.aim.y) < .02, 'aim was right for the call'); assert.ok(wrong.wind.x > .9 && wrong.wind.x < 1.8, `5 mph at 1,000 yd: ${wrong.wind.x} m`);
  const right = (await breakdown(await record({ ...still, called, wind: { field: new WindField(1, 5, 90, 0), at: 5 } })))!;
  assert.ok(Math.hypot(right.wind.x, right.wind.y) < .003);
});
test('a shot in gusting wind is repeated exactly, and the moment of firing matters', async () => {
  const field = new WindField(3, 10, 90, .3), a = await record({ wind: { field, at: 20 } }), b = { ...a, wind: { field, at: 50 } };
  assert.deepEqual(await flyShot(a), await flyShot({ ...a, wind: { field: new WindField(3, 10, 90, .3), at: 20 } }));
  assert.ok(Math.abs(atZ(await flyShot(a), plate.z)!.x - atZ(await flyShot(b), plate.z)!.x) > .01);
});
