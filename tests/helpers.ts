import type { SceneObject, LpsElement, CalcSettings, MeshDef } from '../src/core/model/types';
import { newObject, newRod, newConductor, defaultCalc } from '../src/core/model/factory';
import { DEFAULT_STANDARD } from '../src/core/standards/db';
import { runRollingSphere } from '../src/core/rsm/engine';
import type { RsmResult } from '../src/core/rsm/types';

export { newObject, newRod, newConductor };

export function calc(over: Partial<CalcSettings> = {}): CalcSettings {
  return { ...defaultCalc(), ...over };
}

export function run(objects: SceneObject[], lps: LpsElement[], over: Partial<CalcSettings> = {}, meshes?: MeshDef[]): RsmResult {
  return runRollingSphere({ objects, lps, calc: calc(over), standard: DEFAULT_STANDARD, meshes });
}

export interface Pt {
  p: [number, number, number];
  n: [number, number, number];
  kind: number;
  obj: string;
  status: number;
  depth: number;
}

export function points(r: RsmResult): Pt[] {
  const P = r.points;
  return P.status.map((s, i) => ({
    p: [P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]],
    n: [P.n[i * 3], P.n[i * 3 + 1], P.n[i * 3 + 2]],
    kind: P.kind[i],
    obj: r.objectIds[P.obj[i]],
    status: s,
    depth: P.depth[i],
  }));
}

/** Analytický polomer ochrany tyče výšky h nad rovinou vo výške y nad tou istou rovinou. */
export function protectedRadius(R: number, h: number, y: number): number {
  return Math.sqrt(2 * R * h - h * h) - Math.sqrt(2 * R * y - y * y);
}

/** Hĺbka priehybu gule medzi dvoma zachytávačmi vo vzdialenosti d. */
export function sag(R: number, d: number): number {
  return R - Math.sqrt(R * R - (d / 2) * (d / 2));
}
