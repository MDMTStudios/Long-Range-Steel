// Second-order ballistic effects. Engine-independent: no DOM and no rendering.
// Each effect can be switched on its own so that it can be tested on its own.
// Sources and tolerances are recorded in VERIFICATION.md.
import { CARTRIDGES, type BallisticProfile } from './profiles';

export interface Effects {
  /** Lateral gyroscopic drift (Litz approximation, inside the solver). */
  spinDrift: boolean;
  /** Vertical jump caused by crosswind at the muzzle (Litz regression). */
  aerodynamicJump: boolean;
  /** Earth rotation: horizontal drift and the vertical Eötvös term. */
  coriolis: boolean;
  /** Published BC at several Mach numbers instead of one constant. */
  steppedBc: boolean;
  /** Muzzle velocity changes with powder temperature. */
  powderTemperature: boolean;
}

export const NO_EFFECTS: Readonly<Effects> = {
  spinDrift: false,
  aerodynamicJump: false,
  coriolis: false,
  steppedBc: false,
  powderTemperature: false
};

export interface Site {
  /** Degrees, north positive. */
  latitudeDeg: number;
  /** Compass bearing of the range centreline: 0 north, 90 east. */
  bearingDeg: number;
}

export interface Projectile {
  lengthInches: number;
  /** Inches per turn. Positive is right-hand twist, negative is left-hand. */
  twistInches: number;
  bcByMach?: readonly { mach: number; bc: number }[];
}

export interface BallisticOptions {
  effects: Effects;
  site: Site;
  projectile?: Projectile;
  /** ft/s gained per °C above REFERENCE_TEMP_C. */
  powderFpsPerC: number;
}

export const REFERENCE_TEMP_C = 15;
export const DEFAULT_SITE: Readonly<Site> = { latitudeDeg: 40, bearingDeg: 0 };
export const DEFAULT_OPTIONS: Readonly<BallisticOptions> = {
  effects: NO_EFFECTS,
  site: DEFAULT_SITE,
  powderFpsPerC: 0
};

// G7 BCs: https://www.hornady.com/bc (columns Mach 2.25, 2.0 and 1.75).
// ESTIMATES: bullet lengths. No published figure was found for these bullets.
// Twist rates are design values of this game's fictional rifles.
const PRESET_PROJECTILES: Readonly<Record<string, Projectile>> = {
  '308-168': {
    lengthInches: 1.24,
    twistInches: 10,
    bcByMach: [{ mach: 2.25, bc: 0.263 }, { mach: 2, bc: 0.259 }, { mach: 1.75, bc: 0.251 }]
  },
  '65-140': {
    lengthInches: 1.38,
    twistInches: 8,
    bcByMach: [{ mach: 2.25, bc: 0.326 }, { mach: 2, bc: 0.32 }, { mach: 1.75, bc: 0.31 }]
  },
  '300-195': {
    lengthInches: 1.46,
    twistInches: 10,
    bcByMach: [{ mach: 2.25, bc: 0.294 }, { mach: 2, bc: 0.288 }, { mach: 1.75, bc: 0.285 }]
  }
};

/**
 * Length, twist and stepped BC of a profile's bullet. The player's own length and twist come
 * first, then those of the preset bullet with the same diameter and weight. A custom BC
 * is the player's own figure, so it is never replaced by the published steps.
 * Returns undefined when length or twist is unknown: spin effects are then unavailable.
 */
export function projectileFor(profile: BallisticProfile): Projectile | undefined {
  const preset = CARTRIDGES.find(
    c => c.profile.diameterInches === profile.diameterInches && c.profile.weightGrains === profile.weightGrains
  );
  const data = preset && PRESET_PROJECTILES[preset.id];
  const lengthInches = profile.lengthInches ?? data?.lengthInches, twistInches = profile.twistInches ?? data?.twistInches;
  if (!lengthInches || !twistInches) return undefined;
  const sameBc = preset?.profile.bc === profile.bc && preset.profile.dragModel === profile.dragModel;
  return { lengthInches, twistInches, bcByMach: sameBc ? data!.bcByMach : undefined };
}

/** Miller gyroscopic stability factor with velocity and air-density corrections. */
export function millerStability(
  bullet: { weightGrains: number; diameterInches: number; lengthInches: number; twistInches: number },
  fps: number,
  tempC = 15,
  pressureHpa = 1013.25
): number {
  const twist = Math.abs(bullet.twistInches) / bullet.diameterInches;
  const length = bullet.lengthInches / bullet.diameterInches;
  const base = (30 * bullet.weightGrains) / (twist ** 2 * bullet.diameterInches ** 3 * length * (1 + length ** 2));
  const air = ((tempC * 1.8 + 32 + 460) / 519) * (1013.25 / pressureHpa);
  return base * Math.cbrt(fps / 2800) * air;
}

/**
 * Aerodynamic jump in MOA, up positive.
 * @param crosswindRightMph air moving to the shooter's right. A right-hand twist
 *        then jumps down; wind coming from the right makes it jump up.
 */
export function aerodynamicJumpMoa(
  stability: number,
  lengthCalibers: number,
  crosswindRightMph: number,
  rightHandTwist: boolean
): number {
  const perMph = 0.01 * stability - 0.0024 * lengthCalibers + 0.032;
  return (rightHandTwist ? -1 : 1) * perMph * crosswindRightMph;
}

export function muzzleVelocityFps(fps: number, tempC: number, fpsPerC: number): number {
  return fps + fpsPerC * (tempC - REFERENCE_TEMP_C);
}
