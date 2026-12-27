// Repeatable smooth noise for terrain and textures.
function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const wrap = (v: number, period: number) => period ? ((v % period) + period) % period : v;
/** Value noise, 0 to 1, with its slope. `period` makes it repeat every that many cells. */
export function noise(x: number, y: number, seed = 0, period = 0, slope?: { x: number; y: number }): number {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, i0 = wrap(i, period), i1 = wrap(i + 1, period), j0 = wrap(j, period), j1 = wrap(j + 1, period);
  const a = hash(i0, j0, seed), b = hash(i1, j0, seed), c = hash(i0, j1, seed), d = hash(i1, j1, seed);
  const u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), k = a - b - c + d;
  if (slope) { slope.x = 30 * f * f * (f - 1) ** 2 * (b - a + k * v); slope.y = 30 * g * g * (g - 1) ** 2 * (c - a + k * u); }
  return a + (b - a) * u + (c - a) * v + k * u * v;
}
/** Several sizes of noise added, 0 to 1. */
export function fbm(x: number, y: number, octaves: number, seed = 0, period = 0): number {
  let sum = 0, size = .5, total = 0;
  for (let i = 0; i < octaves; i++) { sum += size * noise(x, y, seed + i, period); total += size; size *= .5; x *= 2; y *= 2; period *= 2; }
  return sum / total;
}
/** Mountain noise, about 0 to 1: detail fades on steep ground, which leaves ridges and worn valleys. */
export function eroded(x: number, y: number, octaves: number, seed = 0): number {
  const s = { x: 0, y: 0 }; let sum = 0, size = .5, dx = 0, dy = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise(x, y, seed + i, 0, s); dx += s.x; dy += s.y;
    sum += size * (1 - Math.abs(2 * n - 1)) / (1 + .55 * (dx * dx + dy * dy)); size *= .5;
    const t = 1.6 * x - 1.2 * y; y = 1.2 * x + 1.6 * y; x = t; // Turned a little each time, so no grid shows.
  }
  return sum;
}
export const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
