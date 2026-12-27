import test from 'node:test';
import assert from 'node:assert/strict';
import { eyepieceZoom, milPixels, scopeFov } from '../src/ballistics';
import { CENTRED, Head, blur, apparentHalfField, exitPupil, lensOffset, lit, overlap, parallax, turret } from '../src/optics';

// Nightforce ATACR 5-25x56 F1, field of view at 100 yd: 18.7 ft at 5x, 4.92 ft at 25x.
test('the phone eyepiece shows the published field of view on every screen shape', () => {
  for (const [height, radius] of [[390, 183], [844, 183], [375, 158], [667, 176]])
    for (const [zoom, feet] of [[5, 18.7], [25, 4.92]]) {
      const fov = scopeFov(eyepieceZoom(zoom, 2 * radius / height));
      const shown = 2 * 300 * Math.tan(fov / 2) * (2 * radius / height);
      assert.ok(Math.abs(shown - feet) < .001, `${zoom}x on ${height}px: ${shown} ft`);
      // The reticle is scaled by the same view: the radius spans half the field in mils.
      const mils = Math.atan(feet / 600) * 1000;
      assert.ok(Math.abs(milPixels(height, fov, mils) - radius) < .001);
    }
});
test('the phone field narrows steadily through the zoom range', () => {
  for (let z = 4; z < 25; z++) assert.ok(eyepieceZoom(z + 1, .9) > eyepieceZoom(z, .9));
});

const near = (a: number, b: number, tolerance: number, label = '') => assert.ok(Math.abs(a - b) <= tolerance, `${label}: ${a} vs ${b}`);
test('exit pupil matches the published 8.3 mm at 5x and 2.3 mm at 25x', () => { near(exitPupil(25), 2.3, .07); near(exitPupil(5), 8.3, .001); });
test('circle overlap agrees with counting points', () => {
  for (const [a, b, d] of [[1.12, 1.5, .9], [5.6, 1.5, 5], [1.5, 1.5, 1], [2, 1, 3.5], [3, 1, 1]]) {
    let inside = 0; const n = 600, size = 2 * a / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = -a + (i + .5) * size, y = -a + (j + .5) * size; if (x * x + y * y < a * a && (x - d) ** 2 + y * y < b * b) inside++; }
    near(overlap(a, b, d), inside * size * size, .01, `${a} ${b} ${d}`);
  }
});
test('eye box: full picture when centred, tighter at high power, a crescent on the correct side', () => {
  near(lit(5, CENTRED, .99, 0), 1, 1e-9); near(lit(25, CENTRED, 0, 0), (2.24 / 3) ** 2, 1e-9); // The beam is narrower than the pupil at 25x.
  const off = { x: 2, y: 0, back: 0 }; near(lit(5, off, 0, 0), 1, 1e-9); assert.ok(lit(25, off, 0, 0) < .4 * lit(25, CENTRED, 0, 0));
  const back = { x: 0, y: 0, back: 40 }; assert.ok(lit(10, back, 0, 0) > .99 && lit(10, back, 1, 0) < .3, 'ring');
  const both = { x: 2, y: 0, back: 25 }; assert.ok(lit(10, both, -1, 0) > lit(10, both, 1, 0) + .3, 'too far back, the shadow is on the side the eye moved to');
  // Traced by hand: a beam from the right of the picture leaves the eyepiece leftward through the crossing point, so at `back` behind it is `spread` to the left.
  const spread = apparentHalfField(10) * 25; near(lit(10, { x: -spread, y: 0, back: 25 }, 1, 0), 1, 1e-9, 'an eye on that beam sees the right edge fully lit');
});
test('parallax: the largest error is half the lens times the focus mismatch, and none in focus', () => {
  // Standard formula: error at the target = D/2 x |target - focus| / focus.
  for (const [target, focus] of [[300, 100], [100, 300], [2286, 914]]) {
    const edge = lensOffset(20, { x: exitPupil(20) / 2, y: 0, back: 0 }).x;
    near(edge, .028, 1e-12); near(Math.abs(parallax(edge, target, focus)) * target, .028 * Math.abs(target - focus) / focus, 1e-9);
  }
  // Published example: 40 mm lens set for 100 yd, target at 25 yd, 15.00 mm.
  near(Math.abs(parallax(.02, 25 * .9144, 100 * .9144)) * 25 * .9144, .015, 1e-9);
  assert.equal(parallax(.02, 500, 500), 0); near(lensOffset(25, { x: 30, y: 40, back: 0 }).x, .028 * .6, 1e-12, 'never outside the lens');
});
test('focus blur grows with the mismatch and with the lens area in use', () => {
  assert.equal(blur(25, 500, 500), 0); near(blur(25, 300, 1000), .056 * (1 / 300 - 1 / 1000), 1e-12); near(blur(5, 300, 1000) / blur(25, 300, 1000), 15 / 56, 1e-9);
});
test('turret turns', () => {
  assert.deepEqual(turret(0), { turn: 0, reading: 0 }); assert.deepEqual(turret(11.9), { turn: 0, reading: 11.9 }); assert.deepEqual(turret(12), { turn: 1, reading: 0 });
  assert.deepEqual(turret(27.4), { turn: 2, reading: 3.4 }); assert.deepEqual(turret(-.3), { turn: -1, reading: 11.7 });
});
test('the head returns after recoil and lags a fast swing', () => {
  const h = new Head(), still = { x: 0, y: 0, back: 0 }, none = { yaw: 0, pitch: 0 };
  h.recoil(1); h.move(.01, none, still, 1); assert.ok(h.position.back > 30); for (let i = 0; i < 200; i++) h.move(.01, none, still, 1); assert.ok(Math.abs(h.position.back) < .1);
  h.move(.016, { yaw: .01, pitch: 0 }, still, 1); assert.ok(h.position.x > 1, 'swinging right moves the eyepiece left, so the eye is on its right');
});
