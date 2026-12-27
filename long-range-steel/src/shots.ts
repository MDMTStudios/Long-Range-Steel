// A fired shot, kept as its inputs. Flying it again gives the same path, so replays need no stored path.
import { PLATES, atZ, type Aim, type BallisticsAdapter, type Conditions, type Sample } from './ballistics';
import { NO_DRAW, type Draw } from './dispersion';
import type { Loadout } from './profiles';
import type { WindField } from './wind';

export interface ShotRecord {
  number: number;
  /** The sighted-in rifle and cartridge, with the effects that were on. */
  adapter: BallisticsAdapter;
  conditions: Conditions;
  /** The changing wind and the moment of firing. Without it the wind in `conditions` blows evenly. */
  wind?: { field: WindField; at: number };
  /** The wind the shooter allowed for, when it was a judgement. */
  called?: { windMph: number; windDeg: number };
  /** Where the shooter meant to point, and the turrets. */
  aim: Aim;
  /** Unsteadiness at the moment of firing, radians. */
  hold: { yaw: number; pitch: number };
  draw: Draw;
  /** Plate chosen on the range card. */
  selected: number;
  loadout: Loadout;
}
/** Where the reticle pointed when the shot broke. */
export const heldAim = (r: ShotRecord): Aim => ({ ...r.aim, yaw: r.aim.yaw + r.hold.yaw, pitch: r.aim.pitch + r.hold.pitch });

function fly(r: ShotRecord, hold: ShotRecord['hold'], draw: Draw, range?: number, asCalled = false): Promise<Sample[]> {
  const conditions = asCalled ? { ...r.conditions, ...r.called } : r.conditions;
  return r.adapter.trajectory(conditions, { ...r.aim, yaw: r.aim.yaw + hold.yaw + draw.yaw, pitch: r.aim.pitch + hold.pitch + draw.pitch }, range, draw.fps, asCalled ? undefined : r.wind?.field.from(r.wind.at));
}
export const flyShot = (r: ShotRecord) => fly(r, r.hold, r.draw);

export interface Offset { x: number; y: number }
export interface Breakdown { aim: Offset; wind: Offset; hold: Offset; rifle: Offset; velocity: Offset; total: Offset }
/**
 * Splits the distance from the plate's centre, in metres at the plate, into what caused it. Each part
 * is the change when that cause is added to the ones before it, so the parts add up exactly.
 * Undefined when the bullet does not reach the plate's distance.
 */
export async function breakdown(r: ShotRecord): Promise<Breakdown | undefined> {
  const plate = PLATES[r.selected], range = Math.hypot(plate.x, plate.z) * 1.1 + 2, still = { yaw: 0, pitch: 0 }, judged = !!r.called;
  const steps = [[still, NO_DRAW, judged], [still, NO_DRAW, false], [r.hold, NO_DRAW, false], [r.hold, { ...r.draw, fps: 0 }, false], [r.hold, r.draw, false]] as const;
  const points: Offset[] = [];
  for (const [hold, draw, asCalled] of steps) {
    const p = atZ(await fly(r, hold, draw, range, asCalled), plate.z);
    if (!p) return undefined;
    points.push({ x: p.x - plate.x, y: p.y - plate.y });
  }
  const change = (i: number) => ({ x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y });
  return { aim: points[0], wind: change(1), hold: change(2), rifle: change(3), velocity: change(4), total: points[4] };
}
