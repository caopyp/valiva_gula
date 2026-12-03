import type { SceneObject, CustomPart, ObjectKind } from '../model/types';
import {
  type ConvexPart,
  boxPart,
  prismPart,
  cylinderPart,
  frustumPart,
  hipRoofPart,
  transformPart,
} from './parts';
import { type Vec3, eulerMatrix, deg2rad } from './vec';
import { substationParts } from './substation';

interface ShapeSpec {
  kind: Exclude<ObjectKind, 'custom'>;
  width: number;
  length: number;
  height: number;
  params: Record<string, number>;
}

const pos = (x: number, min = 1e-3) => (Number.isFinite(x) && x > min ? x : min);

/** Konvexné časti objektu v lokálnych súradniciach (počiatok = stred podstavy). */
export function shapeParts(s: ShapeSpec): ConvexPart[] {
  const w = pos(s.width), l = pos(s.length), h = pos(s.height);
  const p = s.params ?? {};
  switch (s.kind) {
    case 'building':
    case 'box':
    case 'chimney':
    case 'rooftopStructure':
    case 'flatRoof':
    case 'acUnit':
    case 'hvacUnit':
    case 'equipment':
      return [boxPart(w, l, h)];
    case 'cylinder':
    case 'ventPipe':
    case 'mast':
      return [cylinderPart(w / 2, h, Math.round(p.segments ?? 24))];
    case 'gableRoof':
      return [prismPart([[-w / 2, 0], [w / 2, 0], [0, h]], 'y', -l / 2, l / 2)];
    case 'shedRoof': {
      const lo = Math.max(0, Math.min(p.lowHeight ?? 0, h));
      return [prismPart([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, lo]], 'y', -l / 2, l / 2)];
    }
    case 'hipRoof':
      return [hipRoofPart(w, l, h, p.ridgeLength ?? Math.max(0, l - w))];
    case 'parapet': {
      const t = Math.min(pos(p.thickness ?? 0.3), w / 2, l / 2);
      return [
        boxPart(t, l, h, -w / 2 + t / 2, 0),
        boxPart(t, l, h, w / 2 - t / 2, 0),
        boxPart(Math.max(1e-3, w - 2 * t), t, h, 0, -l / 2 + t / 2),
        boxPart(Math.max(1e-3, w - 2 * t), t, h, 0, l / 2 - t / 2),
      ];
    }
    case 'dormer': {
      const rh = Math.max(0, Math.min(p.roofHeight ?? h * 0.4, h - 0.01));
      const wall = h - rh;
      const parts = [boxPart(w, l, wall)];
      if (rh > 1e-3) parts.push(prismPart([[-w / 2, wall], [w / 2, wall], [0, h]], 'y', -l / 2, l / 2));
      return parts;
    }
    case 'skylight': {
      const curb = Math.max(0, Math.min(p.curbHeight ?? 0.3, h));
      const parts: ConvexPart[] = [];
      if (curb > 1e-3) parts.push(boxPart(w, l, curb));
      if (h - curb > 1e-3) parts.push(frustumPart(w * 0.9, l * 0.9, w * 0.5, l * 0.5, h - curb, curb));
      return parts;
    }
    case 'antenna': {
      const d = pos(p.mastDiameter ?? 0.05);
      return [
        cylinderPart(d / 2, h, 12),
        boxPart(w, 0.04, 0.04, 0, 0, h * 0.85),
        boxPart(w * 0.7, 0.04, 0.04, 0, 0, h * 0.7),
      ];
    }
    case 'steelStructure': {
      const pr = Math.min(pos(p.profile ?? 0.15), w / 2, l / 2, h);
      const parts: ConvexPart[] = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) parts.push(boxPart(pr, pr, h, sx * (w / 2 - pr / 2), sy * (l / 2 - pr / 2)));
      if (w - 2 * pr > 1e-3) for (const sy of [-1, 1]) parts.push(boxPart(w - 2 * pr, pr, pr, 0, sy * (l / 2 - pr / 2), h - pr));
      if (l - 2 * pr > 1e-3) for (const sx of [-1, 1]) parts.push(boxPart(pr, l - 2 * pr, pr, sx * (w / 2 - pr / 2), 0, h - pr));
      return parts;
    }
    case 'solarThermal':
    case 'pvArray':
      return panelArray(w, l, h, p);
  }
  return substationParts(s.kind, w, l, h, p) ?? [boxPart(w, l, h)];
}

/** Rady naklonených panelov s nosnými stojkami. */
function panelArray(w: number, L: number, H: number, p: Record<string, number>): ConvexPart[] {
  const rows = Math.max(1, Math.round(p.rows ?? 1));
  const tilt = deg2rad(Math.max(1, Math.min(80, p.tilt ?? 20)));
  const th = 0.04;
  const c = Math.max(0, Math.min(p.clearance ?? 0.3, H - th - 1e-3));
  const pitch = L / rows;
  let dp = (H - th - c) / Math.tan(tilt);
  if (!(dp > 0) || dp > pitch) dp = pitch * 0.95;
  const dz = Math.min(dp * Math.tan(tilt), H - th - c);
  const parts: ConvexPart[] = [];
  const leg = 0.05;
  for (let r = 0; r < rows; r++) {
    const y0 = -L / 2 + r * pitch;
    parts.push(
      prismPart([[y0, c], [y0 + dp, c + dz], [y0 + dp, c + dz + th], [y0, c + th]], 'x', -w / 2, w / 2),
    );
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - leg);
      if (c > 1e-3) parts.push(boxPart(leg, leg, c, x, y0 + leg));
      const rearH = c + dz - (leg * dz) / dp;
      if (rearH > 1e-3) parts.push(boxPart(leg, leg, rearH, x, y0 + dp - leg));
    }
  }
  return parts;
}

function customParts(obj: SceneObject): ConvexPart[] {
  const parts = obj.parts ?? [];
  const base = obj.baseSize ?? [obj.width, obj.length, obj.height];
  const s: Vec3 = [obj.width / pos(base[0]), obj.length / pos(base[1]), obj.height / pos(base[2])];
  const out: ConvexPart[] = [];
  for (const cp of parts) {
    const local = shapeParts(scaledPart(cp, s));
    const m = eulerMatrix(cp.rotation[0], cp.rotation[1], cp.rotation[2]);
    const t: Vec3 = [cp.position[0] * s[0], cp.position[1] * s[1], cp.position[2] * s[2]];
    for (const lp of local) out.push(transformPart(lp, m, t));
  }
  return out;
}

function scaledPart(cp: CustomPart, s: Vec3): ShapeSpec {
  return { kind: cp.kind, width: cp.width * s[0], length: cp.length * s[1], height: cp.height * s[2], params: cp.params };
}

/** Lokálne konvexné časti objektu. */
export function objectLocalParts(obj: SceneObject): ConvexPart[] {
  if (obj.kind === 'custom') return customParts(obj);
  return shapeParts(obj as ShapeSpec);
}

/** Konvexné časti objektu vo svetových súradniciach. */
export function objectWorldParts(obj: SceneObject): ConvexPart[] {
  const m = eulerMatrix(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  return objectLocalParts(obj).map((p) => transformPart(p, m, obj.position));
}

/** Obalový kváder objektu vo svete. */
export function objectAabb(obj: SceneObject): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of objectWorldParts(obj)) {
    for (const v of p.verts) {
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], v[k]);
        max[k] = Math.max(max[k], v[k]);
      }
    }
  }
  return { min, max };
}
