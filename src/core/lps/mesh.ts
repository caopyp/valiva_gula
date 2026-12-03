/**
 * Mrežová sústava na plochách objektu – strecha, šikmé plochy aj zvislé steny.
 *
 * Každá rovinná vonkajšia plocha objektu dostane obvod a vnútorné vodiče v dvoch smeroch
 * s okom najviac `spacing`. Vodiče sú odsadené od povrchu o `offset`; hrany spoločné dvom
 * vybraným plochám sa vytvoria iba raz a odsadia sa tak, aby boli v rovnakej vzdialenosti od
 * oboch plôch (napr. roh budovy, hrana strechy so stenou).
 */
import type { SceneObject, MeshDef, LpsConductor, Vec3 } from '../model/types';
import { objectLocalParts } from '../geometry/objects';
import { newellNormal, partPlanes, type ConvexPart } from '../geometry/parts';
import { type Mat3, add, sub, scale, dot, cross, normalize, len, eulerMatrix, mulMat3 } from '../geometry/vec';
import { KIND_MAP } from '../model/catalog';
import { newConductor, uid } from '../model/factory';

export type MeshFaceGroup = 'roof' | 'slope' | 'wall';

export interface MeshFace {
  /** Stabilný kľúč plochy (pri nezmenených parametroch tvaru). */
  key: string;
  label: string;
  group: MeshFaceGroup;
  /** Vrcholy plochy vo svete (konvexný polygón, vonkajšia orientácia). */
  poly: Vec3[];
  /** Vonkajšia normála vo svete. */
  n: Vec3;
  /** Normála v lokálnych súradniciach objektu. */
  nLocal: Vec3;
  area: number;
  /** Plášť valca (viac fazet) – generuje sa ako prstence a zvislé vodiče. */
  cylinder?: { center: Vec3; axis: Vec3; r: number; z0: number; z1: number; seg: number };
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

function objectMatrix(o: SceneObject): Mat3 {
  return eulerMatrix(o.rotation[0], o.rotation[1], o.rotation[2]);
}

function toWorld(o: SceneObject, m: Mat3, v: Vec3): Vec3 {
  return add(mulMat3(m, v), o.position);
}

function insideLocal(parts: ConvexPart[], own: number, q: Vec3): boolean {
  for (let i = 0; i < parts.length; i++) {
    if (i === own) continue;
    if (partPlanes(parts[i]).every((pl) => dot(pl.n, q) - pl.d <= 1e-6)) return true;
  }
  return false;
}

function wallLabel(nl: Vec3): string {
  const a = (Math.atan2(nl[1], nl[0]) * 180) / Math.PI;
  const named: [number, string][] = [
    [0, '+X'],
    [90, '+Y'],
    [180, '−X'],
    [-180, '−X'],
    [-90, '−Y'],
  ];
  for (const [deg, name] of named) if (Math.abs(a - deg) < 3) return `Stena ${name}`;
  return `Stena (${Math.round(a)}°)`;
}

function slopeLabel(nl: Vec3): string {
  const tilt = Math.round((Math.acos(Math.max(-1, Math.min(1, nl[2]))) * 180) / Math.PI);
  const a = (Math.atan2(nl[1], nl[0]) * 180) / Math.PI;
  const dir = Math.abs(a) < 3 ? '+X' : Math.abs(a - 90) < 3 ? '+Y' : Math.abs(Math.abs(a) - 180) < 3 ? '−X' : Math.abs(a + 90) < 3 ? '−Y' : `${Math.round(a)}°`;
  return `Šikmá plocha ${dir} (sklon ${tilt}°)`;
}

/** Plochy objektu vhodné na mrežovú sústavu (bez spodných a vnútorných plôch). */
export function meshableFaces(o: SceneObject): MeshFace[] {
  const local = objectLocalParts(o);
  const m = objectMatrix(o);
  const out: MeshFace[] = [];
  const round = !!KIND_MAP[o.kind]?.round;
  local.forEach((part, pi) => {
    const sideFacets: { pts: Vec3[]; nl: Vec3 }[] = [];
    part.faces.forEach((f, fi) => {
      const ptsL = f.map((i) => part.verts[i]);
      const nn = newellNormal(ptsL);
      const area = len(nn) / 2;
      if (area < 1e-4) return;
      const nl = normalize(nn);
      if (nl[2] < -0.3) return; // spodná plocha
      const c = ptsL.reduce<Vec3>((acc, p) => add(acc, scale(p, 1 / ptsL.length)), [0, 0, 0]);
      if (insideLocal(local, pi, add(c, scale(nl, 1e-4)))) return; // vnútorná plocha zloženého objektu
      if (round && Math.abs(nl[2]) < 0.3) {
        sideFacets.push({ pts: ptsL, nl });
        return;
      }
      const group: MeshFaceGroup = nl[2] > 0.9 ? 'roof' : nl[2] > 0.3 ? 'slope' : 'wall';
      const label = group === 'roof' ? 'Vrch (strecha)' : group === 'slope' ? slopeLabel(nl) : wallLabel(nl);
      out.push({
        key: `${pi}:${fi}`,
        label: local.length > 1 ? `${label} – časť ${pi + 1}` : label,
        group,
        poly: ptsL.map((p) => toWorld(o, m, p)),
        n: normalize(mulMat3(m, nl)),
        nLocal: nl,
        area,
      });
    });
    if (sideFacets.length >= 3) {
      // plášť valca
      let zmin = Infinity, zmax = -Infinity, cx = 0, cy = 0, n = 0, area = 0;
      for (const s of sideFacets) {
        for (const p of s.pts) {
          zmin = Math.min(zmin, p[2]);
          zmax = Math.max(zmax, p[2]);
          cx += p[0];
          cy += p[1];
          n++;
        }
        area += len(newellNormal(s.pts)) / 2;
      }
      cx /= n;
      cy /= n;
      const r = Math.max(...sideFacets.flatMap((s) => s.pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy))));
      out.push({
        key: `${pi}:side`,
        label: local.length > 1 ? `Plášť – časť ${pi + 1}` : 'Plášť (steny)',
        group: 'wall',
        poly: [],
        n: normalize(mulMat3(m, [1, 0, 0])),
        nLocal: [1, 0, 0],
        area,
        cylinder: { center: [cx, cy, 0], axis: [0, 0, 1], r, z0: zmin, z1: zmax, seg: sideFacets.length },
      });
    }
  });
  return out;
}

/** Nájde plochu objektu podľa bodu (svet) a lokálnej normály zásahu. */
export function faceAt(o: SceneObject, point: Vec3, localNormal: Vec3): MeshFace | null {
  let best: MeshFace | null = null;
  let bestScore = -Infinity;
  for (const f of meshableFaces(o)) {
    if (f.cylinder) {
      if (Math.abs(localNormal[2]) < 0.3) {
        const score = 0.5;
        if (score > bestScore) {
          best = f;
          bestScore = score;
        }
      }
      continue;
    }
    const d = Math.abs(dot(sub(point, f.poly[0]), f.n));
    const al = dot(normalize(localNormal), f.nLocal);
    if (al < 0.95 || d > 0.05) continue;
    const score = al - d;
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}

interface Seg {
  a: Vec3;
  b: Vec3;
}

const key3 = (p: Vec3) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`;
const edgeKey = (a: Vec3, b: Vec3) => {
  const ka = key3(a), kb = key3(b);
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
};

/** Rovnomerné rozdelenie intervalu tak, aby krok nepresiahol `s` (vnútorné deliace body). */
function levels(a0: number, a1: number, s: number): number[] {
  const L = a1 - a0;
  if (L <= 1e-9) return [];
  const k = Math.max(1, Math.ceil(L / s - 1e-9));
  const out: number[] = [];
  for (let i = 1; i < k; i++) out.push(a0 + (i * L) / k);
  return out;
}

/** Vodiče mrežovej sústavy na zvolených plochách (polyline vo svete). */
export function meshPolylines(o: SceneObject, faceKeys: string[], spacing: number, offset: number, groundZ = 0): Vec3[][] {
  const s = Math.max(0.1, spacing);
  const all = meshableFaces(o);
  const faces = all.filter((f) => faceKeys.includes(f.key));
  const planar = faces.filter((f) => !f.cylinder);
  const m = objectMatrix(o);
  const localX = mulMat3(m, [1, 0, 0]);
  const localY = mulMat3(m, [0, 1, 0]);

  // hrany vybraných plôch a ich odsadenie
  const edgeNormals = new Map<string, Vec3[]>();
  for (const f of planar) {
    for (let i = 0; i < f.poly.length; i++) {
      const k = edgeKey(f.poly[i], f.poly[(i + 1) % f.poly.length]);
      const arr = edgeNormals.get(k);
      if (arr) arr.push(f.n);
      else edgeNormals.set(k, [f.n]);
    }
  }
  const edgeOffset = (a: Vec3, b: Vec3, own: Vec3): Vec3 => {
    const ns = edgeNormals.get(edgeKey(a, b)) ?? [own];
    if (ns.length >= 2) {
      const n1 = ns[0], n2 = ns[1];
      const c = dot(n1, n2);
      if (c > -0.9) return scale(add(n1, n2), offset / (1 + c));
    }
    return scale(own, offset);
  };

  const perimeter = new Map<string, Seg>();
  const interior: Seg[] = [];
  const onGround = (p: Vec3) => Math.abs(p[2] - groundZ) < 1e-3;

  for (const f of planar) {
    const P = f.poly;
    const n = f.n;
    // obvod
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if (onGround(a) && onGround(b)) continue; // hrana na teréne
      const k = edgeKey(a, b);
      if (perimeter.has(k)) continue;
      const off = edgeOffset(a, b, n);
      perimeter.set(k, { a: add(a, off), b: add(b, off) });
    }
    // smery mriežky v rovine plochy
    let u: Vec3;
    if (f.group === 'wall') u = normalize(cross([0, 0, 1], n));
    else {
      const ref = Math.abs(dot(localX, n)) < 0.95 ? localX : localY;
      u = normalize(sub(ref, scale(n, dot(ref, n))));
    }
    const v = cross(n, u);
    const o0 = P[0];
    const uv = P.map((p) => [dot(sub(p, o0), u), dot(sub(p, o0), v)] as [number, number]);
    for (const [axis, other] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const lo = Math.min(...uv.map((q) => q[axis]));
      const hi = Math.max(...uv.map((q) => q[axis]));
      for (const c of levels(lo, hi, s)) {
        // priesečníky priamky {axis = c} s hranami polygónu
        const hits: { t: number; e: number }[] = [];
        for (let i = 0; i < uv.length; i++) {
          const A = uv[i], B = uv[(i + 1) % uv.length];
          const da = A[axis] - c, db = B[axis] - c;
          if ((da > 1e-9 && db > 1e-9) || (da < -1e-9 && db < -1e-9)) continue;
          if (Math.abs(A[axis] - B[axis]) < 1e-12) continue;
          const t = da / (A[axis] - B[axis]);
          hits.push({ t: A[other] + t * (B[other] - A[other]), e: i });
        }
        if (hits.length < 2) continue;
        hits.sort((x, y) => x.t - y.t);
        const h0 = hits[0], h1 = hits[hits.length - 1];
        if (h1.t - h0.t < 1e-6) continue;
        const pt = (t: number): Vec3 => {
          const a = axis === 0 ? c : t, b = axis === 0 ? t : c;
          return add(o0, add(scale(u, a), scale(v, b)));
        };
        const pa = pt(h0.t), pb = pt(h1.t);
        const offA = edgeOffset(P[h0.e], P[(h0.e + 1) % P.length], n);
        const offB = edgeOffset(P[h1.e], P[(h1.e + 1) % P.length], n);
        interior.push({ a: add(pa, offA), b: add(pb, offB) });
      }
    }
  }

  const lines: Vec3[][] = chain([...perimeter.values()]);
  for (const sgm of interior) lines.push([sgm.a, sgm.b]);

  // plášte valcov
  for (const f of faces) {
    if (!f.cylinder) continue;
    const cy = f.cylinder;
    const R = cy.r + offset;
    const topSelected = faces.some((g) => !g.cylinder && g.group === 'roof' && g.key.split(':')[0] === f.key.split(':')[0]);
    const ringN = Math.max(cy.seg, 12);
    const toW = (x: number, y: number, z: number) => toWorld(o, m, [x, y, z]);
    const zs = levels(cy.z0, cy.z1, s);
    if (!topSelected) zs.push(cy.z1);
    for (const z of zs) {
      const ring: Vec3[] = [];
      for (let i = 0; i <= ringN; i++) {
        const a = (2 * Math.PI * i) / ringN;
        ring.push(toW(cy.center[0] + R * Math.cos(a), cy.center[1] + R * Math.sin(a), z));
      }
      lines.push(ring);
    }
    const nv = Math.max(4, Math.ceil((2 * Math.PI * cy.r) / s - 1e-9));
    for (let i = 0; i < nv; i++) {
      const a = (2 * Math.PI * i) / nv;
      const x = cy.center[0] + R * Math.cos(a), y = cy.center[1] + R * Math.sin(a);
      lines.push([toW(x, y, cy.z0), toW(x, y, cy.z1 + (topSelected ? offset : 0))]);
    }
  }
  return lines.map((l) => l.map((p) => p.map(r3) as Vec3)).filter((l) => l.length >= 2);
}

/** Spojí úsečky so spoločnými koncovými bodmi do lomených čiar (v uzloch stupňa 2). */
function chain(segs: Seg[]): Vec3[][] {
  const used = new Array(segs.length).fill(false);
  const at = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (const p of [s.a, s.b]) {
      const k = key3(p);
      const arr = at.get(k);
      if (arr) arr.push(i);
      else at.set(k, [i]);
    }
  });
  const out: Vec3[][] = [];
  const extend = (line: Vec3[], forward: boolean) => {
    for (;;) {
      const end = forward ? line[line.length - 1] : line[0];
      const cand = (at.get(key3(end)) ?? []).filter((i) => !used[i]);
      if (cand.length !== 1 || (at.get(key3(end)) ?? []).length !== 2) return;
      const i = cand[0];
      used[i] = true;
      const s = segs[i];
      const next = key3(s.a) === key3(end) ? s.b : s.a;
      if (forward) line.push(next);
      else line.unshift(next);
    }
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const line = [segs[i].a, segs[i].b];
    extend(line, true);
    extend(line, false);
    out.push(line);
  }
  return out;
}

/** Vodiče mrežovej sústavy podľa definície. */
export function meshConductors(o: SceneObject, def: MeshDef, groundZ = 0): LpsConductor[] {
  const lines = meshPolylines(o, def.faces, def.spacing, def.offset, groundZ);
  return lines.map((pts, i) => {
    const c = newConductor('meshConductor', pts, `${def.name} – ${i + 1}`);
    c.group = def.id;
    return c;
  });
}

export function newMeshDef(o: SceneObject, faces: string[], spacing: number, offset: number, lpsClass: MeshDef['lpsClass']): MeshDef {
  return { id: uid('mesh'), name: `Mreža – ${o.name}`, objectId: o.id, faces, spacing, offset, lpsClass };
}

/** Celková dĺžka vodičov [m]. */
export function polylinesLength(lines: Vec3[][]): number {
  let L = 0;
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) L += len(sub(l[i + 1], l[i]));
  return L;
}
