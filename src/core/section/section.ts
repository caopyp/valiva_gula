import type { SceneObject, LpsElement, SectionDef } from '../model/types';
import { isEarthRole } from '../model/catalog';
import { type Vec3, type Vec2, sub, dot, cross, normalize, add, scale, deg2rad, lerp } from '../geometry/vec';
import { buildScene, lpsCapsules, type BuiltScene } from '../geometry/scene';
import { partEdges, type ConvexPart } from '../geometry/parts';
import { DistanceField } from '../rsm/distanceField';
import { traceSphere } from '../rsm/trace';
import type { RsmResult } from '../rsm/types';

export interface SectionPlane {
  o: Vec3;
  n: Vec3;
  /** Os u – vodorovne v rovine rezu (doprava pri pohľade proti normále). */
  u: Vec3;
  /** Os v – nahor v rovine rezu. */
  v: Vec3;
  horizontal: boolean;
}

export function sectionNormal(azimuthDeg: number, tiltDeg: number): Vec3 {
  const a = deg2rad(azimuthDeg), t = deg2rad(tiltDeg);
  return normalize([Math.cos(t) * Math.cos(a), Math.cos(t) * Math.sin(a), Math.sin(t)]);
}

export function sectionPlane(def: Pick<SectionDef, 'origin' | 'azimuth' | 'tilt'>): SectionPlane {
  const n = sectionNormal(def.azimuth, def.tilt);
  let u: Vec3;
  const horizontal = Math.abs(n[2]) > 0.999;
  if (horizontal) {
    u = normalize(sub([1, 0, 0], scale(n, n[0])));
  } else {
    u = normalize(cross([0, 0, 1], n));
  }
  const v = cross(n, u);
  return { o: def.origin, n, u, v, horizontal };
}

export const toUV = (pl: SectionPlane, p: Vec3): Vec2 => {
  const d = sub(p, pl.o);
  return [dot(d, pl.u), dot(d, pl.v)];
};
export const fromUV = (pl: SectionPlane, uv: Vec2): Vec3 => add(pl.o, add(scale(pl.u, uv[0]), scale(pl.v, uv[1])));
export const signedDist = (pl: SectionPlane, p: Vec3) => dot(sub(p, pl.o), pl.n);

/** Prienik konvexnej časti s rovinou – konvexný polygón v súradniciach (u, v), alebo null. */
export function cutConvexPart(part: ConvexPart, pl: SectionPlane): Vec2[] | null {
  const sd = part.verts.map((p) => {
    const s = signedDist(pl, p);
    return Math.abs(s) < 1e-9 ? 1e-9 : s;
  });
  let anyPos = false, anyNeg = false;
  for (const s of sd) {
    if (s > 0) anyPos = true;
    else anyNeg = true;
  }
  if (!anyPos || !anyNeg) return null;
  const pts: Vec2[] = [];
  const seen = new Set<string>();
  for (const f of part.faces) {
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (sd[a] > 0 !== sd[b] > 0) {
        const t = sd[a] / (sd[a] - sd[b]);
        pts.push(toUV(pl, lerp(part.verts[a], part.verts[b], t)));
      }
    }
  }
  const hull = convexHull2(pts);
  return hull.length >= 3 ? hull : null;
}

export function convexHull2(pts: Vec2[]): Vec2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const crossZ = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && crossZ(lower[lower.length - 2], lower[lower.length - 1], q) <= 1e-12) lower.pop();
    lower.push(q);
  }
  const upper: Vec2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && crossZ(upper[upper.length - 2], upper[upper.length - 1], q) <= 1e-12) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Orezanie úsečky na pásmo s ∈ <smin, smax> podľa vzdialenosti od roviny. */
function clipSegment(pl: SectionPlane, a: Vec3, b: Vec3, smin: number, smax: number): [Vec3, Vec3] | null {
  const sa = signedDist(pl, a), sb = signedDist(pl, b);
  let t0 = 0, t1 = 1;
  const ds = sb - sa;
  if (Math.abs(ds) < 1e-12) {
    if (sa < smin || sa > smax) return null;
  } else {
    let ta = (smin - sa) / ds, tb = (smax - sa) / ds;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return [lerp(a, b, t0), lerp(a, b, t1)];
}

export interface SectionCut {
  objectId: string;
  name: string;
  polys: Vec2[][];
  natural: boolean;
}

export interface SectionLps {
  id: string;
  name: string;
  kind: 'rod' | 'airTermination' | 'down' | 'earth' | 'support';
  lines: [Vec2, Vec2][];
  cutPoints: Vec2[];
  inPlane: boolean;
  top?: Vec2;
}

export interface SectionData {
  def: SectionDef;
  plane: SectionPlane;
  cuts: SectionCut[];
  beyond: [Vec2, Vec2][];
  lps: SectionLps[];
  /** Spodná obálka valivej gule (body u, v). */
  envelope: Vec2[] | null;
  /** Stredy charakteristických polôh gule. */
  spheres: Vec2[];
  evalPts: { p: Vec2; status: number }[];
  radius: number;
  groundV: number | null;
  min: Vec2;
  max: Vec2;
}

export interface SectionOptions {
  radius: number;
  groundLevel: number;
  result?: RsmResult | null;
  scene?: BuiltScene;
  field?: DistanceField;
  /** Krok obálky gule [m] (0 = automaticky). */
  envelopeStep?: number;
}

/** Výpočet rezu cez celý model vrátane vodičov bleskozvodu a valivej gule. */
export function computeSection(
  def: SectionDef,
  objects: SceneObject[],
  lps: LpsElement[],
  opts: SectionOptions,
): SectionData {
  const pl = sectionPlane(def);
  const scene = opts.scene ?? buildScene(objects, lps);
  const cuts: SectionCut[] = [];
  const beyond: [Vec2, Vec2][] = [];
  const depth = Math.max(0, def.viewDepth);
  const objById = new Map(objects.map((o) => [o.id, o]));
  const byObj = new Map<string, SectionCut>();

  for (const sp of scene.parts) {
    if (sp.objectIndex < 0) continue;
    const poly = cutConvexPart(sp.part, pl);
    if (poly) {
      let c = byObj.get(sp.objectId);
      if (!c) {
        const o = objById.get(sp.objectId)!;
        c = { objectId: sp.objectId, name: o.name, polys: [], natural: o.naturalAirTermination };
        byObj.set(sp.objectId, c);
        cuts.push(c);
      }
      c.polys.push(poly);
    }
    if (def.showBeyond && depth > 0) {
      for (const e of partEdges(sp.part)) {
        if (e.angle < 20) continue;
        const seg = clipSegment(pl, e.a, e.b, -depth, 0);
        if (!seg) continue;
        const a = toUV(pl, seg[0]), b = toUV(pl, seg[1]);
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) continue;
        beyond.push([a, b]);
      }
    }
  }

  // prvky bleskozvodu
  const band = 0.05;
  const lpsOut: SectionLps[] = [];
  for (const el of lps) {
    if (el.type === 'support') {
      const s = signedDist(pl, el.position);
      if (s <= band && s >= -depth) {
        const a = toUV(pl, el.position);
        const b = toUV(pl, [el.position[0], el.position[1], el.position[2] + el.height]);
        lpsOut.push({ id: el.id, name: el.name, kind: 'support', lines: [[a, b]], cutPoints: [], inPlane: Math.abs(s) < 0.1 });
      }
      continue;
    }
    const kind: SectionLps['kind'] =
      el.type === 'rod'
        ? 'rod'
        : el.role === 'downConductor'
          ? 'down'
          : isEarthRole(el.role)
            ? 'earth'
            : 'airTermination';
    const lines: [Vec2, Vec2][] = [];
    const cutPoints: Vec2[] = [];
    let inPlane = false;
    let top: Vec2 | undefined;
    for (const c of lpsCapsules(el)) {
      const sa = signedDist(pl, c.a), sb = signedDist(pl, c.b);
      if ((sa > 0) !== (sb > 0) && Math.abs(sa - sb) > 1e-12) {
        const t = sa / (sa - sb);
        cutPoints.push(toUV(pl, lerp(c.a, c.b, t)));
      }
      const seg = clipSegment(pl, c.a, c.b, -depth, band);
      if (seg) {
        const a = toUV(pl, seg[0]), b = toUV(pl, seg[1]);
        lines.push([a, b]);
        if (Math.abs(signedDist(pl, seg[0])) < band && Math.abs(signedDist(pl, seg[1])) < band) inPlane = true;
        for (const q of [a, b]) if (!top || q[1] > top[1]) top = q;
      }
    }
    if (lines.length || cutPoints.length) lpsOut.push({ id: el.id, name: el.name, kind, lines, cutPoints, inPlane, top });
  }

  // obal geometrie
  const min: Vec2 = [Infinity, Infinity];
  const max: Vec2 = [-Infinity, -Infinity];
  const grow = (p: Vec2) => {
    min[0] = Math.min(min[0], p[0]);
    min[1] = Math.min(min[1], p[1]);
    max[0] = Math.max(max[0], p[0]);
    max[1] = Math.max(max[1], p[1]);
  };
  cuts.forEach((c) => c.polys.forEach((p) => p.forEach(grow)));
  beyond.forEach(([a, b]) => (grow(a), grow(b)));
  lpsOut.forEach((l) => {
    if (l.kind === 'earth') return;
    l.lines.forEach(([a, b]) => (grow(a), grow(b)));
    l.cutPoints.forEach(grow);
  });
  if (!Number.isFinite(min[0])) {
    // rovina nič nepretína – použijeme priemet obalu scény
    for (const x of [scene.min[0], scene.max[0]])
      for (const y of [scene.min[1], scene.max[1]])
        for (const z of [scene.min[2], scene.max[2]]) grow(toUV(pl, [x, y, z]));
  }

  // terén
  let groundV: number | null = null;
  if (!pl.horizontal && Math.abs(pl.v[2]) > 1e-6) {
    // v rovine rezu: z = o.z + v·v_z (pre zvislý rez v_z = 1)
    groundV = (opts.groundLevel - pl.o[2]) / pl.v[2];
    grow([min[0], groundV]);
  }

  // valivá guľa v reze: stred gule leží v rovine rezu, guľa je 3D (zohľadňuje aj prvky mimo roviny)
  let envelope: Vec2[] | null = null;
  const spheres: Vec2[] = [];
  const R = opts.radius;
  const tiltOk = !pl.horizontal && Math.abs(pl.v[2]) > 0.5;
  if (def.showSphere && tiltOk && R > 0) {
    const field = opts.field ?? new DistanceField(scene, opts.groundLevel);
    // stredy gule počítame v celom dosahu ±R (obálka v blízkosti stavby závisí aj od nich),
    // zobrazujeme iba okolie stavby
    const ext = Math.min(R * 0.5, Math.max(4, 0.25 * (max[0] - min[0]), 0.45 * (max[1] - (groundV ?? min[1]))));
    const u0 = min[0] - R, u1 = max[0] + R;
    const step = opts.envelopeStep && opts.envelopeStep > 0 ? opts.envelopeStep : Math.max(0.02, Math.min(0.25, (u1 - u0) / 900));
    const vTop = max[1] + 2 * R + 1;
    const down = scale(pl.v, -1);
    const centers: Vec2[] = [];
    for (let u = u0; u <= u1 + 1e-9; u += step) {
      const start = fromUV(pl, [u, vTop]);
      const c = traceSphere(field, start, down, R, vTop - min[1] + 4 * R);
      if (c) centers.push(toUV(pl, c));
    }
    // spodná obálka kruhov (rez guľou so stredom v rovine je kruh s polomerom R)
    const lo = min[0] - ext, hi = max[0] + ext;
    envelope = [];
    for (const c of centers) {
      if (c[0] < lo || c[0] > hi) continue;
      let best = Infinity;
      for (const q of centers) {
        const du = c[0] - q[0];
        if (Math.abs(du) >= R) continue;
        const v = q[1] - Math.sqrt(R * R - du * du);
        if (v < best) best = v;
      }
      envelope.push([c[0], best]);
    }
    // charakteristické polohy: lokálne minimá stredu a miesta odpútania od terénu
    const gC = groundV != null ? groundV + R : -Infinity;
    for (let i = 1; i + 1 < centers.length; i++) {
      const c = centers[i];
      if (c[0] < lo || c[0] > hi) continue;
      const onGround = Math.abs(c[1] - gC) < 1e-3;
      const prevG = Math.abs(centers[i - 1][1] - gC) < 1e-3;
      const nextG = Math.abs(centers[i + 1][1] - gC) < 1e-3;
      if (onGround && (!prevG || !nextG)) spheres.push(c);
      else if (!onGround && c[1] < centers[i - 1][1] - 1e-6 && c[1] <= centers[i + 1][1]) spheres.push(c);
    }
    if (spheres.length > 12) spheres.splice(12);
    for (const e of envelope) if (Number.isFinite(e[1])) grow(e);
  }

  // kontrolné body výsledku v blízkosti roviny
  const evalPts: { p: Vec2; status: number }[] = [];
  const res = opts.result;
  if (res) {
    const tolBand = Math.max(0.05, res.settings.sampleSpacing * 0.6);
    const P = res.points;
    for (let i = 0; i < P.status.length; i++) {
      const p: Vec3 = [P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]];
      if (Math.abs(signedDist(pl, p)) <= tolBand) evalPts.push({ p: toUV(pl, p), status: P.status[i] });
    }
  }

  const pad = Math.max(0.5, 0.04 * Math.max(max[0] - min[0], max[1] - min[1]));
  return {
    def,
    plane: pl,
    cuts,
    beyond,
    lps: lpsOut,
    envelope,
    spheres,
    evalPts,
    radius: R,
    groundV,
    min: [min[0] - pad, min[1] - pad],
    max: [max[0] + pad, max[1] + pad],
  };
}
