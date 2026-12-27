import { DragTables } from 'js-ballistics';
import { DEFAULT_PROFILE } from '../src/profiles.ts';

/**
 * Second implementation of the point-mass equations, sharing only the drag table
 * with the package: 3D RK4, drag looked up at every stage, Coriolis as -2 omega x v.
 * Standard sea-level air. Feet and seconds; x downrange, y up, z right.
 */
export function integrate(o: { elevation: number; feet: number; windRightFps?: number | ((feet: number, seconds: number) => number); latitudeDeg?: number; bearingDeg?: number; bc?: number; table?: readonly { Mach: number; CD: number }[] }) {
  const { fps, sightInches } = DEFAULT_PROFILE, bc = o.bc ?? DEFAULT_PROFILE.bc, table = o.table ?? DragTables.G7;
  const cd = (m: number) => {
    let i = 1;
    while (i < table.length - 1 && table[i].Mach < m) i++;
    const a = table[i - 1], b = table[i];
    return a.CD + (b.CD - a.CD) * (m - a.Mach) / (b.Mach - a.Mach);
  };
  const k = 0.076474 * Math.PI / (8 * 144), sound = 1116.45, omega = 7.2921159e-5;
  const lat = (o.latitudeDeg ?? 0) * Math.PI / 180, az = (o.bearingDeg ?? 0) * Math.PI / 180;
  const spin = o.latitudeDeg === undefined ? 0 : omega;
  // Earth rotation vector in downrange / up / right axes.
  const w = [spin * Math.cos(lat) * Math.cos(az), spin * Math.sin(lat), -spin * Math.cos(lat) * Math.sin(az)];
  const across = o.windRightFps ?? 0, windAt = typeof across === 'number' ? () => across : across;
  const f = (s: number[], t: number) => {
    const [, , , vx, vy, vz] = s, rz = vz - windAt(s[0], t), speed = Math.hypot(vx, vy, rz), d = k * cd(speed / sound) * speed / bc;
    return [vx, vy, vz,
      -d * vx - 2 * (w[1] * vz - w[2] * vy),
      -d * vy - 32.17405 - 2 * (w[2] * vx - w[0] * vz),
      -d * rz - 2 * (w[0] * vy - w[1] * vx)];
  };
  let s = [0, -sightInches / 12, 0, fps * Math.cos(o.elevation), fps * Math.sin(o.elevation), 0], t = 0;
  const h = 0.0005, add = (a: number[], b: number[], m: number) => a.map((v, i) => v + b[i] * m);
  for (;;) {
    const k1 = f(s, t), k2 = f(add(s, k1, h / 2), t + h / 2), k3 = f(add(s, k2, h / 2), t + h / 2), k4 = f(add(s, k3, h), t + h);
    const next = s.map((v, i) => v + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    if (next[0] >= o.feet) {
      const q = (o.feet - s[0]) / (next[0] - s[0]);
      return { inchesUp: 12 * (s[1] + (next[1] - s[1]) * q), inchesRight: 12 * (s[2] + (next[2] - s[2]) * q), time: t + h * q };
    }
    s = next; t += h;
  }
}
