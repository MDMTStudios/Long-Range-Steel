// What a real scope does to the picture. Engine-independent: no DOM and no rendering. Lengths are millimetres at the eye, metres on the range.
import { trueField } from './ballistics';

export const OBJECTIVE_MM = 56;
/** Pupil of an eye in daylight. */
export const EYE_PUPIL_MM = 3;
/** Eye position behind the scope relative to the ideal point: right, up, and too far back. */
export interface EyePosition { x: number; y: number; back: number }
export const CENTRED: EyePosition = { x: 0, y: 0, back: 0 };

/** Diameter of the disc of light leaving the eyepiece: objective divided by magnification, held to 8.3 mm at low power by the lenses inside, as published for the ATACR 5-25x56. */
export const exitPupil = (zoom: number) => Math.min(8.3, OBJECTIVE_MM / zoom);
/** Tangent of half the angle the picture fills for the eye. */
export const apparentHalfField = (zoom: number) => zoom * Math.tan(trueField(zoom) / 2);

/** Area shared by two circles. */
export function overlap(a: number, b: number, distance: number): number {
  if (distance >= a + b) return 0;
  if (distance <= Math.abs(a - b)) return Math.PI * Math.min(a, b) ** 2;
  const p = Math.acos((distance ** 2 + a ** 2 - b ** 2) / (2 * distance * a)), q = Math.acos((distance ** 2 + b ** 2 - a ** 2) / (2 * distance * b));
  return a * a * (p - Math.sin(2 * p) / 2) + b * b * (q - Math.sin(2 * q) / 2);
}
/**
 * Share of the pupil that is lit for a point of the picture, 0 to 1. Every point sends a beam as wide as the exit pupil;
 * all beams cross at the ideal distance. Behind it the beam from the right of the picture lies to the left, and so on, so the beams of the edge miss the pupil, which is the black ring or crescent.
 * @param u,v place in the picture, 0 at the centre and 1 at the edge; right and up.
 */
export function lit(zoom: number, eye: EyePosition, u: number, v: number): number {
  const spread = apparentHalfField(zoom) * eye.back, pupil = EYE_PUPIL_MM / 2;
  return overlap(exitPupil(zoom) / 2, pupil, Math.hypot(u * spread + eye.x, v * spread + eye.y)) / (Math.PI * pupil * pupil);
}

/** Where on the front lens the eye looks through, metres from its centre. */
export function lensOffset(zoom: number, eye: EyePosition): { x: number; y: number } {
  const k = zoom / 1000, limit = OBJECTIVE_MM / 2000, size = Math.hypot(eye.x, eye.y) * k, scale = size > limit ? limit / size : 1;
  return { x: eye.x * k * scale, y: eye.y * k * scale };
}
/** Angle in radians by which the reticle moves over a target when looking through a point `offset` metres off the lens centre. */
export const parallax = (offset: number, target: number, focus: number) => offset * (1 / focus - 1 / target);
/** Angular diameter in radians of the blur of a point. The eye's pupil limits the lens area in use at low magnification. */
export const blur = (zoom: number, target: number, focus: number) => Math.min(OBJECTIVE_MM, EYE_PUPIL_MM * zoom) / 1000 * Math.abs(1 / target - 1 / focus);

export const MILS_PER_TURN = 12, ZERO_STOP = -0.5;
/** What the elevation turret shows: full turns, and the number at the mark. */
export function turret(mils: number): { turn: number; reading: number } {
  const clicks = Math.round(mils * 10), turn = Math.floor(clicks / (MILS_PER_TURN * 10));
  return { turn, reading: (clicks - turn * MILS_PER_TURN * 10) / 10 };
}

/** The shooter's head: drifts a little, lags behind a fast swing, and is thrown back by recoil. */
export class Head {
  readonly position: EyePosition = { x: 0, y: 0, back: 0 };
  private lag = { x: 0, y: 0, back: 0 };
  /**
   * @param swing how far the rifle turned since the last step, radians right and up
   * @param drift smooth noise with standard deviation 1 on three axes
   */
  move(dt: number, swing: { yaw: number; pitch: number }, drift: { x: number; y: number; back: number }, steadiness: number): void {
    const settle = Math.exp(-dt / 0.18);
    // The eye sits about 0.25 m behind the pivot. Swinging the muzzle right moves the eyepiece left, which leaves the eye on its right until the head follows.
    this.lag.x = clamp(this.lag.x * settle + swing.yaw * 250, 9);
    this.lag.y = clamp(this.lag.y * settle + swing.pitch * 250, 9);
    this.lag.back *= Math.exp(-dt / 0.3);
    this.position.x = this.lag.x + drift.x * 0.3 * steadiness;
    this.position.y = this.lag.y + drift.y * 0.3 * steadiness;
    this.position.back = this.lag.back + drift.back * 3 * steadiness;
  }
  recoil(strength: number): void { this.lag.back = 45 * strength; this.lag.y -= 2.5 * strength; }
  centre(): void { this.lag = { x: 0, y: 0, back: 0 }; Object.assign(this.position, CENTRED); }
}
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
