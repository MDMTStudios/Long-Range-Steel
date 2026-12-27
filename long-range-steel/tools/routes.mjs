// Writes each man's route for the whole ride into public/campaign/dead-air/m01_world.json as `path`:
// where he waits out of the cabin's sight, his window (the level's own line), and where he goes afterwards.
// The cover spots below were found with the page's ray tests against the town's own triangles
// (`__mission.probe` and `__mission.clear`, 2026-12-27): each is on the same floor, can be walked to in a straight
// line, and is hidden from the cabin until he steps off (or, for a spot after the window, once he is there).
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../public/campaign/dead-air/m01_world.json', import.meta.url), world = JSON.parse(readFileSync(file, 'utf8')), END = world.durationMs;
const SPOTS = {
  // The roof has no lasting cover: he waits behind the first chimney, crosses the gap, turns at the second and goes back.
  S1: { before: [[36, 10, -35]], after: [[49, 10, -33], [36, 10, -35]] },
  S2: { before: [[96.5, 1.53, -43]], after: [[110.5, 1.53, -42]] },          // under the awnings
  S5: { before: [[269, 32, -47]], after: [[277, 32, -47]] },                  // behind the arch's piers
  S7: { before: [[386, 44, -47]], after: [[412, 44, -47]] },                  // inside the glasshouses at both ends of the bridge
  P1: { before: [[527, 58, -40.4]], after: [[532, 58, -41.4]] },              // the doors behind the arcade
};
const at = (k, ms) => k.feetStart.map((v, i) => v + (k.feetEnd[i] - v) * (ms - k.startMs) / (k.endMs - k.startMs)), dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
for (const k of world.tracks) {
  const speed = dist(k.feetStart, k.feetEnd) / (k.endMs - k.startMs) * 1000, spots = SPOTS[k.id];
  if (k.prop) k.path = [{ atMs: 0, feet: at(k, 0) }, { atMs: END, feet: at(k, END) }];       // carried by a boat or a cable car, on its course all ride
  else if (!spots) k.path = [{ atMs: 0, feet: k.feetStart }, { atMs: k.startMs, feet: k.feetStart }, { atMs: k.endMs, feet: k.feetEnd }, { atMs: END, feet: k.feetEnd }]; // in the crane's cab
  else {
    const before = [], after = []; let t = k.startMs, p = k.feetStart;
    for (const spot of [...spots.before].reverse()) { t -= dist(spot, p) / speed * 1000; before.unshift({ atMs: Math.round(t), feet: spot }); p = spot; }
    t = k.endMs; p = k.feetEnd;
    for (const spot of spots.after) { t += dist(spot, p) / speed * 1000; after.push({ atMs: Math.round(t), feet: spot }); p = spot; }
    k.path = [{ atMs: 0, feet: before[0].feet }, ...before, { atMs: k.startMs, feet: k.feetStart }, { atMs: k.endMs, feet: k.feetEnd }, ...after, { atMs: Math.max(END, after.at(-1).atMs), feet: after.at(-1).feet }];
  }
}
writeFileSync(file, JSON.stringify(world, null, 2) + '\n'); console.log(world.tracks.map(k => `${k.id}: ${k.path.length} points`).join(', '));
