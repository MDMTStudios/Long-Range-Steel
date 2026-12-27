// Wind that changes along the range and with time. Engine-independent: no DOM and no rendering.
// The flags, the meter and the bullet all read this one field.
import { STREAMS, knotNoise, random } from './dispersion';

/** Air movement in mph: `right` across the range, `down` away from the shooter. */
export interface WindVector { right: number; down: number }
/** Wind met by a bullet at a distance (metres from the shooter) and flight time (seconds). */
export type WindAlong = (metres: number, seconds: number) => WindVector;

const RAD = Math.PI / 180;
/** Bearings describe where the air is going: 0 downrange, 90 right, 180 toward the shooter. */
export const windVector = (mph: number, deg: number): WindVector => ({ right: mph * Math.sin(deg * RAD), down: mph * Math.cos(deg * RAD) });
export const windSpeed = (w: WindVector) => Math.hypot(w.right, w.down);
export const windBearing = (w: WindVector) => (Math.atan2(w.right, w.down) / RAD + 360) % 360;

// Share of the variance, metres between knots along the range, seconds between knots:
// lasting differences between parts of the range, passing gusts, and flutter. Game settings, not measurements.
const BANDS = [[0.35, 350, 150], [0.4, 200, 20], [0.25, 80, 5]] as const;
/** Gusts across the wind are weaker than gusts along it. */
const CROSS = 0.8;

export class WindField {
  private readonly mean: WindVector;
  /** @param variation standard deviation of the speed as a fraction of the average; 0 is a steady, even wind. */
  constructor(readonly seed: number, readonly mph: number, readonly deg: number, readonly variation: number) {
    this.mean = windVector(mph, deg);
  }
  at(metres: number, seconds: number): WindVector {
    const { right, down } = this.mean;
    if (!this.variation || !this.mph) return { right, down };
    const noise = (channel: number) => BANDS.reduce((sum, [share, length, time], i) =>
      sum + Math.sqrt(share) * knotNoise(this.seed, STREAMS.wind + channel + i, metres / length, seconds / time), 0);
    const along = 1 + this.variation * noise(0), across = this.variation * CROSS * noise(BANDS.length);
    return { right: right * along + down * across, down: down * along - right * across };
  }
  /** Average over the last moments, as a vane, a flag or a meter shows it. */
  reading(metres: number, seconds: number, over = 1): WindVector {
    const n = 5, sum = { right: 0, down: 0 };
    for (let i = 0; i < n; i++) { const w = this.at(metres, seconds - over * i / (n - 1)); sum.right += w.right / n; sum.down += w.down / n; }
    return sum;
  }
  /** What a bullet fired at this moment flies through. */
  from(seconds: number): WindAlong { return (metres, flight) => this.at(metres, seconds + flight); }
}

/** An unknown wind for a session: 3 to 15 mph from any direction. */
export function surpriseWind(seed: number): { mph: number; deg: number } {
  const next = random(seed, STREAMS.surprise, 0);
  return { mph: 3 + 12 * next(), deg: 360 * next() };
}

/** A called wind in the terms of the solver. The part along the range counts too: on a lane at an angle it blows across the bullet. */
export const windConditions = (w: WindVector) => ({ windMph: windSpeed(w), windDeg: windBearing(w) });

/** Degrees a flag stands out from its pole: the marksmanship rule of 4 degrees per mph, up to level. */
export const flagAngle = (mph: number) => Math.min(90, 4 * mph);

/** Distances that have a flag: about a third of the plates, spread along the range. */
export const hasFlag = (index: number, plates: number) => index % (plates > 6 ? 3 : 2) === 0;
