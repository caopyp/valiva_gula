import type { DistanceField } from './distanceField';
import type { Vec3 } from '../geometry/vec';

/**
 * Sledovanie gule (sphere tracing): posúva stred gule z bodu `from` v smere `dir` (jednotkový),
 * kým sa guľa s polomerom R prvýkrát nedotkne prekážky. Vracia polohu stredu pri dotyku,
 * alebo null, ak k dotyku nedôjde do vzdialenosti maxT.
 */
export function traceSphere(field: DistanceField, from: Vec3, dir: Vec3, R: number, maxT: number, eps = 1e-4): Vec3 | null {
  let t = 0;
  for (let i = 0; i < 2000 && t <= maxT; i++) {
    const x = from[0] + dir[0] * t, y = from[1] + dir[1] * t, z = from[2] + dir[2] * t;
    const d = field.distance(x, y, z, R + 1e3) - R;
    if (d <= eps) return [x, y, z];
    t += Math.max(d, eps * 0.5);
  }
  return null;
}

/** Spustí guľu zvislo zhora na pozíciu (x, y) – vracia výšku stredu pri dotyku. */
export function dropSphere(field: DistanceField, x: number, y: number, R: number, zTop: number): number {
  const c = traceSphere(field, [x, y, zTop], [0, 0, -1], R, zTop - (field.groundZ ?? -1e6) + R);
  return c ? c[2] : (field.groundZ ?? 0) + R;
}

export interface RollingPath {
  centers: Vec3[];
  /** Začiatočné indexy jednotlivých prechodov. */
  passes: number[];
}

/**
 * Dráha valivej gule pre animáciu: guľa sa valí ponad celú stavbu v rovnobežných prechodoch
 * (hadovito), v každom kroku spustená zhora do dotyku s terénom, stavbou alebo zachytávačom.
 */
export function rollingPath(
  field: DistanceField,
  min: Vec3,
  max: Vec3,
  R: number,
  opts: { step?: number; passSpacing?: number; axis?: 'x' | 'y' } = {},
): RollingPath {
  const axis = opts.axis ?? 'x';
  const ext = Math.max(max[0] - min[0], max[1] - min[1]);
  const step = opts.step ?? Math.max(0.1, Math.min(0.5, ext / 200));
  const spacing = opts.passSpacing ?? Math.max(1, Math.min(R / 3, ext / 8));
  const a0 = axis === 'x' ? 0 : 1, b0 = axis === 'x' ? 1 : 0;
  const aMin = min[a0] - R * 0.9, aMax = max[a0] + R * 0.9;
  const bMin = min[b0] - R * 0.3, bMax = max[b0] + R * 0.3;
  const zTop = max[2] + 2 * R + 1;
  const centers: Vec3[] = [];
  const passes: number[] = [];
  let k = 0;
  for (let b = bMin; b <= bMax + 1e-9; b += spacing, k++) {
    passes.push(centers.length);
    const n = Math.ceil((aMax - aMin) / step);
    for (let i = 0; i <= n; i++) {
      const a = k % 2 === 0 ? aMin + i * step : aMax - i * step;
      const x = axis === 'x' ? a : b, y = axis === 'x' ? b : a;
      centers.push([x, y, dropSphere(field, x, y, R, zTop)]);
    }
  }
  return { centers, passes };
}
