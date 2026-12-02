import type { SceneObject, LpsElement } from '../model/types';
import { type ConvexPart, type Plane, partPlanes, partAabb, boxPart, translatePart } from './parts';
import { objectWorldParts } from './objects';
import type { Vec3 } from './vec';
import { isEarthRole } from '../model/catalog';

export interface ScenePart {
  part: ConvexPart;
  planes: Plane[];
  min: Vec3;
  max: Vec3;
  objectId: string;
  objectIndex: number;
  /** Poradie časti v rámci objektu (zhodné s objectLocalParts). */
  localPart: number;
  evaluate: boolean;
  /** Náhodná zachytávacia sústava. */
  interceptor: boolean;
}

export interface SceneCapsule {
  a: Vec3;
  b: Vec3;
  r: number;
  elementId: string;
  interceptor: boolean;
}

export interface BuiltScene {
  parts: ScenePart[];
  capsules: SceneCapsule[];
  objects: SceneObject[];
  min: Vec3;
  max: Vec3;
}

/** Geometria podpery vedenia (malý blok). */
export function supportPart(pos: Vec3, height: number): ConvexPart {
  return translatePart(boxPart(0.16, 0.16, Math.max(0.01, height)), pos);
}

/** Úsečky (kapsuly) prvku bleskozvodu. */
export function lpsCapsules(el: LpsElement): SceneCapsule[] {
  if (el.type === 'rod') {
    const top: Vec3 = [el.base[0], el.base[1], el.base[2] + el.height];
    return [{ a: el.base, b: top, r: el.diameter / 2, elementId: el.id, interceptor: el.interceptor }];
  }
  if (el.type === 'conductor') {
    const out: SceneCapsule[] = [];
    for (let i = 0; i + 1 < el.points.length; i++) {
      out.push({ a: el.points[i], b: el.points[i + 1], r: el.diameter / 2, elementId: el.id, interceptor: el.interceptor });
    }
    return out;
  }
  return [];
}

/** Zostaví výpočtovú scénu: konvexné časti objektov + kapsuly zachytávačov. */
export function buildScene(objects: SceneObject[], lps: LpsElement[]): BuiltScene {
  const parts: ScenePart[] = [];
  const capsules: SceneCapsule[] = [];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const grow = (a: Vec3, b: Vec3) => {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], a[k]);
      max[k] = Math.max(max[k], b[k]);
    }
  };
  objects.forEach((obj, objectIndex) => {
    objectWorldParts(obj).forEach((part, localPart) => {
      const bb = partAabb(part);
      grow(bb.min, bb.max);
      parts.push({
        part,
        planes: partPlanes(part),
        min: bb.min,
        max: bb.max,
        objectId: obj.id,
        objectIndex,
        localPart,
        evaluate: obj.protect && !obj.naturalAirTermination,
        interceptor: obj.naturalAirTermination,
      });
    });
  });
  for (const el of lps) {
    if (el.type === 'support') {
      const part = supportPart(el.position, el.height);
      const bb = partAabb(part);
      grow(bb.min, bb.max);
      parts.push({ part, planes: partPlanes(part), min: bb.min, max: bb.max, objectId: el.id, objectIndex: -1, localPart: 0, evaluate: false, interceptor: false });
      continue;
    }
    for (const c of lpsCapsules(el)) {
      // uzemnenie pod terénom do výpočtu nevstupuje
      if (el.type === 'conductor' && isEarthRole(el.role)) continue;
      capsules.push(c);
      grow(
        [Math.min(c.a[0], c.b[0]) - c.r, Math.min(c.a[1], c.b[1]) - c.r, Math.min(c.a[2], c.b[2]) - c.r],
        [Math.max(c.a[0], c.b[0]) + c.r, Math.max(c.a[1], c.b[1]) + c.r, Math.max(c.a[2], c.b[2]) + c.r],
      );
    }
  }
  if (!Number.isFinite(min[0])) {
    min.splice(0, 3, -10, -10, 0);
    max.splice(0, 3, 10, 10, 1);
  }
  return { parts, capsules, objects, min, max };
}

/** Je bod vo vnútri (alebo na hranici) konvexnej časti? */
export function insidePart(sp: ScenePart, q: Vec3, eps = 1e-9): boolean {
  if (q[0] < sp.min[0] - eps || q[1] < sp.min[1] - eps || q[2] < sp.min[2] - eps) return false;
  if (q[0] > sp.max[0] + eps || q[1] > sp.max[1] + eps || q[2] > sp.max[2] + eps) return false;
  for (const pl of sp.planes) {
    if (pl.n[0] * q[0] + pl.n[1] * q[1] + pl.n[2] * q[2] - pl.d > eps) return false;
  }
  return true;
}
