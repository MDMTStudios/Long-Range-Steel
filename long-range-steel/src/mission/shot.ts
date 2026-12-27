// A shot from a moving cabin at a moving man. Pure numbers: no drawing, headless-testable.
// The bullet is flown by the game's one ballistics adapter, in the cabin's own frame of reference:
// there the air blows backwards at the cabin's speed, and the whole path is then carried along with the cabin.
// For a cabin at constant velocity this is exact (Galilean relativity), not an approximation.
import { EYE, type Aim, type BallisticsAdapter, type Conditions, type Sample, type Vec } from '../ballistics';
import { windConditions } from '../wind';

export interface Track { id: string; startMs: number; endMs: number; feetStart: number[]; feetEnd: number[]; aimPoint: number[]; prop: string | null; propOffset: number[] | null; clip: string; cycleSec: number; yawRad: number;
  /** Where he is through the whole ride: waiting in cover, his window, and where he goes after it. Made by tools/cover.mjs. */
  path?: { atMs: number; feet: number[] }[] }
export interface World { durationMs: number; defaultVerticalFov?: number; cameraPath: { atMs: number; eye: number[] }[]; tracks: Track[] }
/** A standing man for the bullet: a upright capsule from the soles. Shoulders are about 0.45 m wide. */
export const BODY = { height: 1.8, radius: 0.22 };
const MPH = 2.2369363;
const vec = ([x, y, z]: number[]): Vec => ({ x, y, z });
const lerp = (a: number[], b: number[], f: number) => a.map((v, i) => v + (b[i] - v) * f);

/** The player's eye, which is the cabin's origin. */
export function cabinEye(world: World, ms: number): Vec {
  const [a, b] = world.cameraPath;
  return vec(lerp(a.eye, b.eye, Math.max(0, Math.min(1, (ms - a.atMs) / (b.atMs - a.atMs)))));
}
/** Metres per second. */
export function cabinVelocity(world: World): Vec {
  const [a, b] = world.cameraPath, s = (b.atMs - a.atMs) / 1000;
  return { x: (b.eye[0] - a.eye[0]) / s, y: (b.eye[1] - a.eye[1]) / s, z: (b.eye[2] - a.eye[2]) / s };
}
/** Where the man's soles are. Outside his window he keeps his line, so a late bullet can be judged. */
export function feetAt(track: Track, ms: number): Vec {
  return vec(lerp(track.feetStart, track.feetEnd, (ms - track.startMs) / (track.endMs - track.startMs)));
}
/** Where the man's soles are at any moment of the ride. Inside his window this is `feetAt`. */
export function positionAt(track: Track, ms: number): Vec {
  const p = track.path;
  if (!p?.length) return feetAt(track, Math.max(track.startMs, Math.min(track.endMs, ms)));
  if (ms <= p[0].atMs) return vec(p[0].feet);
  for (let i = 1; i < p.length; i++) if (ms <= p[i].atMs) return vec(lerp(p[i - 1].feet, p[i].feet, (ms - p[i - 1].atMs) / Math.max(1, p[i].atMs - p[i - 1].atMs)));
  return vec(p[p.length - 1].feet);
}
/** Metres per second over the ground at that moment, and the way he faces: the track's own in his window, else the way he walks. */
export function motionAt(track: Track, ms: number): { speed: number; yawRad: number } {
  const a = positionAt(track, ms - 50), b = positionAt(track, ms + 50), dx = b.x - a.x, dz = b.z - a.z, speed = Math.hypot(dx, dz) / .1;
  return { speed, yawRad: ms >= track.startMs && ms < track.endMs || speed < .05 || track.prop ? track.yawRad : Math.atan2(dx, dz) };
}
export const trackVelocity = (t: Track): Vec => { const s = (t.endMs - t.startMs) / 1000; return { x: (t.feetEnd[0] - t.feetStart[0]) / s, y: (t.feetEnd[1] - t.feetStart[1]) / s, z: (t.feetEnd[2] - t.feetStart[2]) / s }; };

/**
 * The bullet's path over the ground. `t` counts from the shot.
 * @param calm the true weather; its wind is taken as zero at dawn in the harbor.
 */
export async function flight(adapter: BallisticsAdapter, calm: Conditions, aim: Aim, world: World, fireMs: number, range = 320, fpsOffset = 0): Promise<Sample[]> {
  const v = cabinVelocity(world), eye = cabinEye(world, fireMs);
  // Seen from the cabin, still air travels backwards: right = +x, downrange = -z.
  const apparent = windConditions({ right: -v.x * MPH, down: v.z * MPH });
  const path = await adapter.trajectory({ ...calm, ...apparent }, aim, range, fpsOffset);
  // The solver's wind is horizontal only, so the cabin's slow climb is added by the lag rule
  // (Didion: deflection = wind x (time - distance / muzzle velocity)): the bullet keeps distance / muzzle velocity of it.
  const v0 = path[0].velocity;
  return path.map(p => ({ x: eye.x + p.x + v.x * p.t, y: eye.y + p.y - EYE + v.y * Math.hypot(p.x, p.z) / v0, z: eye.z + p.z + v.z * p.t, t: p.t, velocity: p.velocity }));
}

/** Closest distance between segments p1-q1 and p2-q2 (Ericson, Real-Time Collision Detection, 5.1.9). */
export function segmentDistance(p1: Vec, q1: Vec, p2: Vec, q2: Vec): { distance: number; s: number } {
  const sub = (a: Vec, b: Vec) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }), dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), clamp = (v: number) => Math.max(0, Math.min(1, v));
  let s = 0, t = 0;
  if (a > 1e-12 && e > 1e-12) {
    const b = dot(d1, d2), c = dot(d1, r), denom = a * e - b * b;
    s = denom > 1e-12 ? clamp((b * f - c * e) / denom) : 0;
    t = (b * s + f) / e;
    if (t < 0) { t = 0; s = clamp(-c / a); } else if (t > 1) { t = 1; s = clamp((b - c) / a); }
  } else if (a > 1e-12) s = clamp(-dot(d1, r) / a); else if (e > 1e-12) t = clamp(f / e);
  const c1 = { x: p1.x + d1.x * s, y: p1.y + d1.y * s, z: p1.z + d1.z * s }, c2 = { x: p2.x + d2.x * t, y: p2.y + d2.y * t, z: p2.z + d2.z * t };
  return { distance: Math.hypot(c1.x - c2.x, c1.y - c2.y, c1.z - c2.z), s };
}

/**
 * Where the bullet meets the man, if it does: he walks on while it flies.
 * @param until seconds of flight after which something else has stopped the bullet.
 * @param gone a moment after which he is no longer there, for tests.
 */
export function bodyHit(path: Sample[], track: Track, fireMs: number, until = Infinity, gone = Infinity): Sample | undefined {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    if (a.t > until) return;
    const ms = fireMs + (a.t + b.t) * 500;
    if (ms >= gone) return;
    const feet = positionAt(track, ms), low = { ...feet, y: feet.y + BODY.radius }, high = { ...feet, y: feet.y + BODY.height - BODY.radius };
    const { distance, s } = segmentDistance(a, b, low, high);
    if (distance <= BODY.radius) { const t = a.t + (b.t - a.t) * s; return t <= until ? { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s, z: a.z + (b.z - a.z) * s, t, velocity: a.velocity } : undefined; }
  }
}

/** How far the bullet passes from a point of the man's body, `height` above his soles, at its nearest. Metres, with the offsets seen from the shooter. */
export function passes(path: Sample[], track: Track, fireMs: number, eye: Vec, height: number): { right: number; up: number; t: number } {
  let best = { right: Infinity, up: Infinity, t: 0 }, least = Infinity;
  for (const p of path) {
    const f = positionAt(track, fireMs + p.t * 1000), dx = p.x - f.x, dy = p.y - f.y - height, dz = p.z - f.z, d = Math.hypot(dx, dy, dz);
    if (d < least) {
      least = d;
      const yaw = Math.atan2(f.x - eye.x, -(f.z - eye.z));
      best = { right: dx * Math.cos(yaw) + dz * Math.sin(yaw), up: dy, t: p.t };
    }
  }
  return best;
}

/** The aim that puts the bullet through the middle of the man, allowing for his walk, the cabin's travel and the drop. Used by tests and the test bridge only. */
export async function leadAim(fly: (aim: Aim) => Promise<Sample[]>, track: Track, fireMs: number, eye: Vec, height = BODY.height * .62): Promise<Aim> {
  const f = positionAt(track, fireMs), aim: Aim = { yaw: Math.atan2(f.x - eye.x, -(f.z - eye.z)), pitch: Math.atan2(f.y + height - eye.y, Math.hypot(f.x - eye.x, f.z - eye.z)), elevation: 0, windage: 0 };
  for (let i = 0; i < 8; i++) {
    const miss = passes(await fly(aim), track, fireMs, eye, height), at = positionAt(track, fireMs + miss.t * 1000), range = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
    aim.yaw -= miss.right / range; aim.pitch -= miss.up / range;
    if (Math.hypot(miss.right, miss.up) < .002) break;
  }
  return aim;
}
