// A bullet's own drag curve: reading it from text and preparing it for the solver. Engine-independent.
export interface DragPoint { mach: number; cd: number }
export const DRAG_LIMITS = { points: [5, 500], mach: [0, 10], cd: [0.02, 2] } as const;

/**
 * Reads "Mach Cd" pairs, one per line, separated by spaces, tabs, commas or semicolons. Lines that are not
 * all numbers (headings) are skipped. Lapua .drg files put Cd first; the column that rises all the way is Mach.
 */
export function parseDrag(text: string): DragPoint[] {
  const rows = text.split(/\r?\n/).map(line => line.trim().split(/[\s,;]+/).filter(Boolean))
    .filter(cells => cells.length >= 2 && cells.every(c => /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(c))).map(cells => cells.map(Number));
  if (!rows.length) throw new Error('No drag points found. Enter one "Mach Cd" pair per line, for example 1.00 0.380.');
  const rises = (column: number) => rows.every((r, i) => !i || r[column] > rows[i - 1][column]);
  const machFirst = rises(0) || !rises(1), points = rows.map(r => machFirst ? { mach: r[0], cd: r[1] } : { mach: r[1], cd: r[0] });
  const errors = dragErrors(points);
  if (errors.length) throw new Error(errors.join(' '));
  return points;
}
export function dragErrors(value: unknown): string[] {
  const { points: [fewest, most], mach: [slow, fast], cd: [low, high] } = DRAG_LIMITS;
  if (!Array.isArray(value) || value.length < fewest || value.length > most) return [`A drag curve needs ${fewest}–${most} points.`];
  const points = value as DragPoint[], within = (n: unknown, a: number, b: number) => typeof n === 'number' && n >= a && n <= b;
  if (!points.every(p => p && within(p.mach, slow, fast) && within(p.cd, low, high))) return [`Drag points must be Mach ${slow}–${fast} and Cd ${low}–${high}.`];
  if (!points.every((p, i) => !i || p.mach > points[i - 1].mach)) return ['Mach must rise from line to line in the drag curve.'];
  return points.at(-1)!.mach < 1.2 ? ['The drag curve must reach at least Mach 1.2.'] : [];
}
export const dragText = (points: readonly DragPoint[]) => points.map(p => `${p.mach} ${p.cd}`).join('\n');
/** Sectional density, lb/in². With the bullet's own curve this is its ballistic coefficient. */
export const sectionalDensity = (weightGrains: number, diameterInches: number) => weightGrains / 7000 / diameterInches ** 2;
/** The curve in the solver's format, held level beyond its ends. */
export function dragTable(points: readonly DragPoint[]): { Mach: number; CD: number }[] {
  const table = points.map(p => ({ Mach: p.mach, CD: p.cd })), first = table[0], last = table.at(-1)!;
  if (first.Mach > 0) table.unshift({ Mach: 0, CD: first.CD });
  if (last.Mach < 10) table.push({ Mach: 10, CD: last.CD });
  return table;
}
