// A turret seen from behind the rifle, as the shooter sees it: the knurled cap, the scale turning past the index line.
// Drawing and the drag that turns it; what a click does is the caller's business.
import { MILS_PER_TURN, turret } from './optics';

/** Degrees of the turret's turn per mil. */
const PER_MIL = 360 / MILS_PER_TURN, RAD = Math.PI / 180;
/** Finger travel for one 0.1 mil click, CSS pixels. Slower than the surface itself, so that single clicks are easy. */
export const CLICK_PIXELS = 13;

/**
 * @param side the windage turret: it lies on its side with the cap to the right, as on the right of a scope, and its
 * numbers count both ways from 0 and carry L or R. R stands below the index, so pushing the near face up dials right.
 * On the elevation turret higher numbers stand to the left, so turning the near face to the right dials up.
 */
export function drawKnob(canvas: HTMLCanvasElement, mils: number, side: boolean) {
  const cw = canvas.clientWidth, ch = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 3);
  if (!cw || !ch) return;
  if (canvas.width !== Math.round(cw * ratio) || canvas.height !== Math.round(ch * ratio)) { canvas.width = Math.round(cw * ratio); canvas.height = Math.round(ch * ratio); }
  const g = canvas.getContext('2d')!; g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, cw, ch);
  // The side turret is the same drawing turned a quarter turn: its length runs down the screen, its cap points right.
  const w = side ? ch : cw, h = side ? cw : ch, way = side ? -1 : 1;
  if (side) { g.translate(cw, 0); g.rotate(Math.PI / 2); }
  const cx = w / 2, R = w / 2 - 3, capTop = 2, capMid = h * .2, capEnd = h * .44, bandEnd = h * .8;
  const shade = (y0: number, y1: number, inset: number, light: string, dark: string) => {
    const fill = g.createLinearGradient(cx - R, 0, cx + R, 0); fill.addColorStop(0, '#060807'); fill.addColorStop(.28, dark); fill.addColorStop(.5, light); fill.addColorStop(.72, dark); fill.addColorStop(1, '#060807');
    g.fillStyle = fill; g.beginPath(); g.roundRect(cx - R + inset, y0, 2 * (R - inset), y1 - y0, 3); g.fill();
  };
  // The cap: two knurled rings that turn with the scale.
  for (const [y0, y1, inset] of [[capTop, capMid, 2], [capMid + 2, capEnd, 0]] as const) {
    shade(y0, y1, inset, '#3b443c', '#1d231f');
    for (let a = -90 + ((mils * PER_MIL) % 12 + 12) % 12; a < 90; a += 12) {
      const x = cx - (R - inset) * Math.sin(a * RAD), width = 5 * Math.cos(a * RAD);
      if (width < .6) continue;
      g.fillStyle = `rgba(150,168,138,${.25 + .6 * Math.cos(a * RAD)})`; g.beginPath(); g.roundRect(x - width / 2, y0 + 3, width, y1 - y0 - 6, width / 2); g.fill();
    }
  }
  // The scale.
  shade(capEnd + 1, bandEnd, 4, '#1b1f1d', '#0d100f');
  g.save(); g.beginPath(); g.rect(cx - R + 4, capEnd, 2 * (R - 4), bandEnd - capEnd); g.clip();
  g.strokeStyle = g.fillStyle = '#e9ece2'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const first = Math.ceil((mils - 2.9) * 10 - 1e-6), lastTick = Math.floor((mils + 2.9) * 10 + 1e-6), bandH = bandEnd - capEnd;
  for (let k = first; k <= lastTick; k++) {
    const a = (k / 10 - mils) * PER_MIL * RAD, facing = Math.cos(a), x = cx - way * (R - 4) * Math.sin(a), whole = k % 10 === 0, half = k % 5 === 0;
    g.globalAlpha = Math.min(1, facing * 1.6); g.lineWidth = Math.max(.6, (whole ? 1.5 : 1) * facing);
    g.beginPath(); g.moveTo(x, bandEnd); g.lineTo(x, bandEnd - bandH * (whole ? .42 : half ? .3 : .2)); g.stroke();
    if (whole) {
      const m = k / 10, label = side ? (m ? `${Math.abs(m)}${m > 0 ? 'R' : 'L'}` : '0') : String(((m % MILS_PER_TURN) + MILS_PER_TURN) % MILS_PER_TURN);
      g.save(); g.translate(x, capEnd + bandH * (side ? .34 : .3)); if (side) g.rotate(-Math.PI / 2); g.scale(side ? 1 : Math.max(.2, facing), side ? Math.max(.2, facing) : 1); g.font = `${Math.round(bandH * (side ? .36 : .46))}px Arial`; g.fillText(label, 0, 0); g.restore();
    }
  }
  g.restore(); g.globalAlpha = 1;
  // The base, with the index line and one line for each full turn above the first.
  shade(bandEnd, h - 1, 10, '#2a322b', '#161b18');
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, bandEnd - 1); g.lineTo(cx, h - 3); g.stroke();
  const turns = side ? 0 : Math.max(0, turret(mils).turn); g.lineWidth = 1.3;
  for (let i = 0; i < Math.min(3, turns); i++) { const y = bandEnd + 4 + i * 4; g.beginPath(); g.moveTo(cx - 12, y); g.lineTo(cx + 12, y); g.stroke(); }
}

/** Dragging to the right turns the turret up; on the upright scale of the side turret, dragging up turns it right. Every CLICK_PIXELS is one click. */
export function bindKnob(canvas: HTMLElement, click: (direction: 1 | -1) => void, vertical = false) {
  const along = (e: PointerEvent) => vertical ? -e.clientY : e.clientX;
  let last: number | undefined, id = -1;
  canvas.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); id = e.pointerId; canvas.setPointerCapture(id); last = along(e); });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== id || last === undefined) return;
    while (Math.abs(along(e) - last) >= CLICK_PIXELS) { const d = along(e) > last ? 1 : -1; last += d * CLICK_PIXELS; click(d); }
  });
  for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, e => { if (e.pointerId === id) { last = undefined; id = -1; } });
  canvas.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') click(1); else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') click(-1); else return; e.preventDefault(); e.stopPropagation(); });
}
