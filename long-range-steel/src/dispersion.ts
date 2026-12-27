// What makes two identical shots land apart. Engine-independent: no DOM and no rendering.
// Every draw depends only on the session seed and the shot number, so any shot can be repeated.
import type { Plate } from './ballistics';

export interface Spread {
  /** Standard deviation of muzzle velocity, ft/s. */
  velocitySdFps: number;
  /** Average five-shot group of rifle and ammunition, centre to centre, in true MOA. */
  groupMoa: number;
  /** Standard deviation of the unsteadied aim on each axis, mil. */
  wobbleMil: number;
}
export const DEFAULT_SPREAD: Readonly<Spread> = { velocitySdFps: 10, groupMoa: 0.75, wobbleMil: 0.06 };
/** Fraction of the wobble left while holding steady. */
export const STEADY = 0.2;

/** Mean five-shot extreme spread divided by the per-axis standard deviation. See VERIFICATION.md. */
export const FIVE_SHOT_FACTOR = 3.066;
const MOA = Math.PI / 10800;
/** Per-axis standard deviation, radians, of a rifle that averages this five-shot group. */
export const groupSigma = (groupMoa: number) => groupMoa * MOA / FIVE_SHOT_FACTOR;

/** Uniform numbers in [0,1) for one seed, purpose and index (mulberry32 over a mixed key). */
export function random(seed: number, stream: number, index: number): () => number {
  let state = seed | 0;
  for (const part of [stream, index]) {
    state = Math.imul(state ^ (state >>> 16), 0x45d9f3b) + Math.imul(part | 0, 0x9e3779b1) | 0;
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d);
  }
  return () => {
    state = state + 0x6d2b79f5 | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Standard normal number (Box–Muller). */
export function normal(next: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

/** Keeps every use of the seed separate. */
export const STREAMS = { shot: 1, wobble: 2, wind: 20, surprise: 40 } as const;
/** What chance added to one shot. */
export interface Draw { fps: number; yaw: number; pitch: number }
export const NO_DRAW: Readonly<Draw> = { fps: 0, yaw: 0, pitch: 0 };
export function drawShot(seed: number, shot: number, spread: Spread): Draw {
  const next = random(seed, STREAMS.shot, shot), sigma = groupSigma(spread.groupMoa);
  return { fps: normal(next) * spread.velocitySdFps, yaw: normal(next) * sigma, pitch: normal(next) * sigma };
}

// Slow drift, breathing and tremor: seconds between random knots, and share of the variance.
const WOBBLE_BANDS = [[1.7, 0.6], [0.6, 0.3], [0.17, 0.1]] as const;
// Mean over a knot interval of the sum of squared cubic B-spline weights.
const SPLINE_VARIANCE = 151 / 315;
function splineWeights(t: number): { knot: number; weights: number[] } {
  const knot = Math.floor(t), f = t - knot, g = 1 - f;
  return { knot, weights: [g * g * g / 6, (3 * f * f * f - 6 * f * f + 4) / 6, (3 * g * g * g - 6 * g * g + 4) / 6, f * f * f / 6] };
}
/** Smooth noise over two coordinates, mean 0 and variance 1. */
export function knotNoise(seed: number, stream: number, x: number, y: number): number {
  const a = splineWeights(x), b = splineWeights(y);
  let sum = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) sum += a.weights[i] * b.weights[j] * normal(random(seed, stream, Math.imul(a.knot + i, 65537) + b.knot + j));
  return sum / SPLINE_VARIANCE;
}
function smoothNoise(seed: number, channel: number, t: number): number {
  const { knot, weights } = splineWeights(t);
  let sum = 0;
  for (let i = 0; i < 4; i++) sum += weights[i] * normal(random(seed, STREAMS.wobble + channel, knot + i));
  return sum / Math.sqrt(SPLINE_VARIANCE);
}
/**
 * Where the unsteady hold points at a moment, as multiples of the wobble's standard deviation.
 * It depends on time only, so the frame rate cannot change it, and it never settles into a pattern.
 */
export function wobble(seed: number, seconds: number): { yaw: number; pitch: number } {
  const axis = (offset: number) => WOBBLE_BANDS.reduce((sum, [period, share], i) => sum + Math.sqrt(share) * smoothNoise(seed, offset + i, seconds / period), 0);
  return { yaw: axis(0), pitch: axis(WOBBLE_BANDS.length) };
}

/** Standard normal distribution function (Abramowitz and Stegun 26.2.17, error below 7.5e-8). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}
function integrate(f: (x: number) => number, from: number, to: number, steps: number): number {
  const h = (to - from) / steps; // Simpson's rule
  let sum = f(from) + f(to);
  for (let i = 1; i < steps; i++) sum += f(from + i * h) * (i % 2 ? 4 : 2);
  return sum * h / 3;
}
/** Chance that a point spread normally around (x, y) lands on a plate centred at 0. */
export function plateChance(plate: Pick<Plate, 'width' | 'height' | 'shape'>, x: number, y: number, sigmaX: number, sigmaY: number): number {
  const halfWidth = plate.width / 2, halfHeight = plate.height / 2, sx = Math.max(sigmaX, 1e-6), sy = Math.max(sigmaY, 1e-6);
  const between = (half: number, centre: number, sigma: number) => normalCdf((half - centre) / sigma) - normalCdf((-half - centre) / sigma);
  if (plate.shape === 'square') return between(halfWidth, x, sx) * between(halfHeight, y, sy);
  const from = Math.max(-halfWidth, x - 6 * sx), to = Math.min(halfWidth, x + 6 * sx);
  if (from >= to) return 0;
  // Across the plate as u = halfWidth * sin(a), which keeps the round edge smooth.
  return integrate(a => {
    const u = halfWidth * Math.sin(a), chord = Math.cos(a);
    return Math.exp(-(((u - x) / sx) ** 2) / 2) / (sx * Math.sqrt(2 * Math.PI)) * between(halfHeight * chord, y, sy) * halfWidth * chord;
  }, Math.asin(from / halfWidth), Math.asin(to / halfWidth), 96);
}
/**
 * Chance of hitting a plate with the solution centred on it. Muzzle velocity moves the impact along
 * `offset(z)`, z standard deviations from the average; rifle and wobble spread it around that point.
 */
export function hitChance(plate: Pick<Plate, 'width' | 'height' | 'shape'>, sigmaX: number, sigmaY: number, offset: (z: number) => { x: number; y: number }): number {
  // Enough steps that the impact moves only a small part of the plate from one to the next.
  const a = offset(-1), b = offset(1), travel = Math.max(Math.abs(b.x - a.x) / 2 / (plate.width + sigmaX), Math.abs(b.y - a.y) / 2 / (plate.height + sigmaY));
  const steps = 2 * Math.ceil(Math.min(3000, Math.max(80, 320 * travel)) / 2);
  return integrate(z => {
    const { x, y } = offset(z);
    return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * plateChance(plate, x, y, sigmaX, sigmaY);
  }, -5, 5, steps);
}
