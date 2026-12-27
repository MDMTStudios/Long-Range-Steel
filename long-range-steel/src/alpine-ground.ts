// Shape of Granite Pass in metres: a glacial valley that rises gently away from the shooter, between eroded granite walls.
// Used by both the picture and the bullet. x is right; d is downrange.
import { eroded, fbm, smooth } from './noise';

export interface Pad { x: number; d: number }
/** Height of the valley floor without its dips. It curves upward only, so every sight line from the bench stays above it. */
export const valleyFloor = (d: number) => 26 * Math.pow(Math.max(0, d) / 2300, 1.7);
/** Half the width of the floor. */
export const valleyWidth = (d: number) => 105 + .2 * Math.max(0, d);

export function alpineHeight(x: number, d: number, pads: readonly Pad[]): number {
  // Dips only ever go below the floor line, and level out at the bench and at each plate.
  const bend = (fbm(d / 420, x / 420, 3, 11) - .5) * 90, outside = Math.abs(x + bend * .4) - valleyWidth(d) - bend * .5;
  const wall = smooth(0, 900, outside), end = smooth(2750, 5600, d), behind = smooth(120, 1500, -d);
  let level = 1 - smooth(18, 90, Math.hypot(x, d)), berm = 0;
  for (const p of pads) {
    const dx = x - p.x, dz = d - p.d, size = Math.max(3.6, Math.min(10, p.d * .0145));
    if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
    level = Math.max(level, 1 - smooth(5, 34, Math.hypot(dx, dz)));
    // An earth bank to stop misses, narrow enough to leave the neighbouring lanes open.
    berm = Math.max(berm, (3.4 + size * .28) * Math.exp(-((dx / size) ** 2) - ((dz - 10) / 4.2) ** 2) * (.86 + .28 * fbm(x / 3, d / 3, 2, 71)));
  }
  const dips = (4.2 * fbm(x / 130, d / 130, 3, 31) + .5 * fbm(x / 17, d / 17, 3, 37)) * (1 - level);
  let h = valleyFloor(Math.min(d, 2750)) - .12 - dips + berm - .05 * fbm(x / 2.2, d / 2.2, 2, 41);
  // Scree and forest slopes first, then the walls.
  const lift = Math.max(0, outside);
  if (lift > 0) h += Math.min(lift, 700) * .17 * smooth(0, 160, lift) + 9 * fbm(x / 70, d / 70, 3, 51) * smooth(0, 120, lift);
  const mass = Math.max(wall, end, behind * .8);
  if (mass > 0) {
    const peaks = eroded(x / 1500 + 7.3, d / 1500 + 2.1, 11, 101), swell = fbm(x / 3100, d / 3100, 2, 131);
    h += Math.pow(mass, 1.35) * (180 + 1500 * peaks * (.55 + .8 * swell));
  }
  return h;
}
