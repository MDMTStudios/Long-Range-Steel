// The rifle of campaign mission 1, as Daniel set it on 2026-12-27: a 14.5-inch AR-15, 77 gr Sierra MatchKing at 2,550 fps,
// under a Trijicon Credo 1-8x28 with the MRAD segmented circle reticle. Pure numbers, headless-testable.
import { milPixels, scopeFov } from '../ballistics';
import type { BallisticProfile } from '../profiles';
import type { ReticleMark } from '../reticles';

/**
 * Bullet: Sierra #9377, .224 in, 77 gr, G1 BC .362 from 1,700 to 3,000 fps (Sierra's own velocity bands; the mission's
 * bullets never leave that band): https://www.sierrabullets.com/?p=15292
 * Muzzle velocity is Daniel's figure for the 14.5-inch barrel. Sight height and zero are assumptions: a scope in a
 * one-piece mount on a flat-top AR sits about 2.6 in over the bore, and 100 yards is the zero a mil reticle is used with.
 * No bullet length is given, so spin drift is left out: Sierra does not publish one, and at 100 yards it is a few millimetres.
 */
export const MISSION_PROFILE: BallisticProfile = { name: '5.56 · 77 gr Sierra MatchKing · 14.5 in', fps: 2550, diameterInches: .224, weightGrains: 77, bc: .362, dragModel: 'G1', sightInches: 2.6, zeroYards: 100 };
/** Self-loading: the next shot is ready as fast as a trigger can be pressed again with any aim. A game value. */
export const MISSION_CYCLE_SECONDS = .25;

/**
 * Trijicon Credo 1-8x28 (CR828-C-2900032): 105.8 ft at 1x and 13.2 ft at 8x, at 100 yards (Trijicon's specification,
 * https://www.trijicon.com/products/details/cr828-c-2900032, as also listed by OpticsPlanet), joined by a power law.
 * First focal plane, 0.1 mil clicks.
 */
export const POWER: readonly [number, number] = [1, 8];
/** True field of view, radians. */
export const scopeField = (power: number) => 2 * Math.atan(105.8 / 600 * Math.pow(power, Math.log(13.2 / 105.8) / Math.log(8)));
/** Zoom for `scopeFov` at which an eyepiece filling `fill` of the screen height shows that field. */
export const scopeZoom = (power: number, fill: number) => Math.tan(58 * Math.PI / 360) * fill / Math.tan(scopeField(power) / 2);

/**
 * The reticle, in milliradians: a segmented circle around a small centre cross with a dot, and mil marks on the lines.
 * The layout follows published descriptions and pictures of the Credo's MRAD segmented circle reticle.
 * I found no manufacturer's sheet with its dimensions, so the sizes here are my own: they are not Trijicon's.
 */
export const RETICLE = { circleRadius: 9, circleWidth: .9, dot: .35, line: .12 };
export function reticleMarks(): ReticleMark[] {
  const marks: ReticleMark[] = [], { circleRadius: R, circleWidth, dot, line } = RETICLE;
  const stroke = (x: number, y: number, x2: number, y2: number, width = line) => marks.push({ kind: 'line', x, y, x2, y2, width });
  // Four arcs, open at 12, 3, 6 and 9 o'clock.
  for (let quarter = 0; quarter < 4; quarter++) for (let i = 0; i < 12; i++) {
    const a = (quarter * 90 + 14 + i * 62 / 12) * Math.PI / 180, b = (quarter * 90 + 14 + (i + 1) * 62 / 12) * Math.PI / 180;
    stroke(R * Math.cos(a), R * Math.sin(a), R * Math.cos(b), R * Math.sin(b), circleWidth);
  }
  marks.push({ kind: 'dot', x: 0, y: 0, diameter: dot });
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) stroke(dx * .6, dy * .6, dx * (dy > 0 ? 30 : 6), dy * (dy > 0 ? 30 : 6));
  // Whole mils on the side lines, whole and half mils down the lower one for holding over.
  for (let m = 1; m <= 5; m++) for (const s of [-1, 1]) stroke(s * m, -.35, s * m, .35);
  for (let n = 2; n <= 20; n++) { const m = n / 2, half = n % 2 ? .3 : .6; stroke(-half, m, half, m); if (n % 4 === 0) marks.push({ kind: 'text', x: 1.3, y: m + .05, text: String(m), size: .8 }); }
  return marks;
}
const MARKS = reticleMarks();
/** Lit red, as with the illumination on in daylight. */
export function drawMissionReticle(ctx: CanvasRenderingContext2D, cx: number, cy: number, viewportHeight: number, zoom: number) {
  const px = (m: number) => milPixels(viewportHeight, scopeFov(zoom), m);
  ctx.save(); ctx.strokeStyle = ctx.fillStyle = '#b3160f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineCap = 'butt';
  for (const m of MARKS) {
    if (m.kind === 'line') { ctx.lineWidth = Math.max(.75, px(m.width)); ctx.beginPath(); ctx.moveTo(cx + px(m.x), cy + px(m.y)); ctx.lineTo(cx + px(m.x2), cy + px(m.y2)); ctx.stroke(); }
    else if (m.kind === 'dot') { ctx.beginPath(); ctx.arc(cx + px(m.x), cy + px(m.y), Math.max(1, px(m.diameter / 2)), 0, Math.PI * 2); ctx.fill(); }
    else if (px(m.size) >= 6) { ctx.font = `${px(m.size)}px Arial`; ctx.fillText(m.text, cx + px(m.x), cy + px(m.y)); }
  }
  ctx.restore();
}
