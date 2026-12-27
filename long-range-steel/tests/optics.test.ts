import test from 'node:test';
import assert from 'node:assert/strict';
import { eyepieceZoom, milPixels, scopeFov } from '../src/ballistics';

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
