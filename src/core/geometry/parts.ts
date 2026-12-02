import {
  type Vec3,
  type Mat3,
  add,
  sub,
  cross,
  dot,
  normalize,
  mulMat3,
  scale,
  len,
} from './vec';

/**
 * Konvexný mnohosten – základný geometrický prvok. Každý objekt je zjednotením konvexných častí,
 * čo umožňuje presné testy „bod vo vnútri“, rezy na uzavreté obrysy a robustné vzorkovanie plôch.
 */
export interface ConvexPart {
  verts: Vec3[];
  /** Steny ako polygóny s vonkajšou orientáciou (proti smeru hodinových ručičiek zvonku). */
  faces: number[][];
}

export interface Plane {
  n: Vec3;
  d: number;
}

const WELD = 1e-7;

/** Normála polygónu (Newellova metóda) – nenormalizovaná. */
export function newellNormal(pts: Vec3[]): Vec3 {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return [x, y, z];
}

/**
 * Vytvorí konvexný mnohosten z vrcholov a stien; steny automaticky orientuje smerom von
 * (vzhľadom na ťažisko vrcholov), zlúči zhodné vrcholy a odstráni degenerované steny.
 */
export function convexPolyhedron(verts: Vec3[], faces: number[][]): ConvexPart {
  // zlúčenie zhodných vrcholov
  const map: number[] = [];
  const out: Vec3[] = [];
  for (const v of verts) {
    let found = -1;
    for (let j = 0; j < out.length; j++) {
      const o = out[j];
      if (Math.abs(o[0] - v[0]) < WELD && Math.abs(o[1] - v[1]) < WELD && Math.abs(o[2] - v[2]) < WELD) {
        found = j;
        break;
      }
    }
    if (found < 0) {
      found = out.length;
      out.push([v[0], v[1], v[2]]);
    }
    map.push(found);
  }
  const c: Vec3 = [0, 0, 0];
  for (const v of out) {
    c[0] += v[0] / out.length;
    c[1] += v[1] / out.length;
    c[2] += v[2] / out.length;
  }
  const newFaces: number[][] = [];
  for (const f of faces) {
    const idx: number[] = [];
    for (const i of f) {
      const m = map[i];
      if (idx.length === 0 || idx[idx.length - 1] !== m) idx.push(m);
    }
    while (idx.length > 1 && idx[0] === idx[idx.length - 1]) idx.pop();
    if (new Set(idx).size < 3) continue;
    const pts = idx.map((i) => out[i]);
    const n = newellNormal(pts);
    if (len(n) < 1e-12) continue;
    const fc = pts.reduce<Vec3>((acc, p) => add(acc, scale(p, 1 / pts.length)), [0, 0, 0]);
    if (dot(n, sub(fc, c)) < 0) idx.reverse();
    newFaces.push(idx);
  }
  return { verts: out, faces: newFaces };
}

/** Kváder so stredom podstavy v (cx, cy, z0). */
export function boxPart(w: number, l: number, h: number, cx = 0, cy = 0, z0 = 0): ConvexPart {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - l / 2, y1 = cy + l / 2, z1 = z0 + h;
  const v: Vec3[] = [
    [x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1],
  ];
  return convexPolyhedron(v, [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ]);
}

/**
 * Hranol z konvexného profilu. Profil je zadaný v rovine (a, z), vytiahnutie pozdĺž osi `axis`
 * ('y' → a = x, 'x' → a = y) v rozsahu <c0, c1>.
 */
export function prismPart(profile: [number, number][], axis: 'x' | 'y', c0: number, c1: number): ConvexPart {
  const prof = dedupe2(profile);
  const n = prof.length;
  const v: Vec3[] = [];
  const mk = (a: number, z: number, c: number): Vec3 => (axis === 'y' ? [a, c, z] : [c, a, z]);
  for (const [a, z] of prof) v.push(mk(a, z, c0));
  for (const [a, z] of prof) v.push(mk(a, z, c1));
  const faces: number[][] = [];
  faces.push(prof.map((_, i) => i));
  faces.push(prof.map((_, i) => n + i));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, j, n + j, n + i]);
  }
  return convexPolyhedron(v, faces);
}

function dedupe2(p: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const q of p) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last[0] - q[0]) > 1e-9 || Math.abs(last[1] - q[1]) > 1e-9) out.push(q);
  }
  while (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) out.pop();
    else break;
  }
  return out;
}

/** Valec (mnohouholníkový hranol) so stredom podstavy v (cx, cy, z0). */
export function cylinderPart(r: number, h: number, seg = 24, cx = 0, cy = 0, z0 = 0): ConvexPart {
  const v: Vec3[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (2 * Math.PI * i) / seg;
    v.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z0]);
  }
  for (let i = 0; i < seg; i++) {
    const a = (2 * Math.PI * i) / seg;
    v.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z0 + h]);
  }
  const faces: number[][] = [];
  faces.push([...Array(seg).keys()]);
  faces.push([...Array(seg).keys()].map((i) => seg + i));
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    faces.push([i, j, seg + j, seg + i]);
  }
  return convexPolyhedron(v, faces);
}

/** Zrezaný ihlan (obdĺžnik w1×l1 dole, w2×l2 hore). */
export function frustumPart(w1: number, l1: number, w2: number, l2: number, h: number, z0 = 0): ConvexPart {
  const v: Vec3[] = [
    [-w1 / 2, -l1 / 2, z0], [w1 / 2, -l1 / 2, z0], [w1 / 2, l1 / 2, z0], [-w1 / 2, l1 / 2, z0],
    [-w2 / 2, -l2 / 2, z0 + h], [w2 / 2, -l2 / 2, z0 + h], [w2 / 2, l2 / 2, z0 + h], [-w2 / 2, l2 / 2, z0 + h],
  ];
  return convexPolyhedron(v, [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ]);
}

/** Valbová strecha: podstava w×l, hrebeň dĺžky `ridge` pozdĺž osi Y vo výške h. */
export function hipRoofPart(w: number, l: number, h: number, ridge: number): ConvexPart {
  const r = Math.max(0, Math.min(ridge, l));
  const v: Vec3[] = [
    [-w / 2, -l / 2, 0], [w / 2, -l / 2, 0], [w / 2, l / 2, 0], [-w / 2, l / 2, 0],
    [0, -r / 2, h], [0, r / 2, h],
  ];
  return convexPolyhedron(v, [
    [0, 1, 2, 3],
    [0, 1, 4],
    [1, 2, 5, 4],
    [2, 3, 5],
    [3, 0, 4, 5],
  ]);
}

export function transformPart(p: ConvexPart, m: Mat3, t: Vec3, s: Vec3 = [1, 1, 1]): ConvexPart {
  return {
    verts: p.verts.map((v) => add(mulMat3(m, [v[0] * s[0], v[1] * s[1], v[2] * s[2]]), t)),
    faces: p.faces.map((f) => f.slice()),
  };
}

export function translatePart(p: ConvexPart, t: Vec3): ConvexPart {
  return { verts: p.verts.map((v) => add(v, t)), faces: p.faces.map((f) => f.slice()) };
}

/** Roviny stien (n·x = d, n smeruje von). */
export function partPlanes(p: ConvexPart): Plane[] {
  return p.faces.map((f) => {
    const pts = f.map((i) => p.verts[i]);
    const n = normalize(newellNormal(pts));
    const c = pts.reduce<Vec3>((acc, q) => add(acc, scale(q, 1 / pts.length)), [0, 0, 0]);
    return { n, d: dot(n, c) };
  });
}

/** Trojuholníky časti (vejárová triangulácia konvexných stien). */
export function partTriangles(p: ConvexPart): Vec3[][] {
  const tris: Vec3[][] = [];
  for (const f of p.faces) {
    for (let i = 1; i + 1 < f.length; i++) tris.push([p.verts[f[0]], p.verts[f[i]], p.verts[f[i + 1]]]);
  }
  return tris;
}

/** Objem (kladný pri správnej vonkajšej orientácii). */
export function partVolume(p: ConvexPart): number {
  let v = 0;
  for (const [a, b, c] of partTriangles(p)) v += dot(a, cross(b, c)) / 6;
  return v;
}

export interface PartEdge {
  a: Vec3;
  b: Vec3;
  n1: Vec3;
  n2: Vec3;
  /** Uhol medzi normálami susedných stien [°]. */
  angle: number;
}

/** Hrany časti so susednými normálami. */
export function partEdges(p: ConvexPart): PartEdge[] {
  const planes = partPlanes(p);
  const map = new Map<string, { a: number; b: number; f: number[] }>();
  p.faces.forEach((f, fi) => {
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const e = map.get(key);
      if (e) e.f.push(fi);
      else map.set(key, { a, b, f: [fi] });
    }
  });
  const out: PartEdge[] = [];
  for (const e of map.values()) {
    const n1 = planes[e.f[0]].n;
    const n2 = e.f.length > 1 ? planes[e.f[1]].n : n1;
    const c = Math.max(-1, Math.min(1, dot(n1, n2)));
    out.push({ a: p.verts[e.a], b: p.verts[e.b], n1, n2, angle: (Math.acos(c) * 180) / Math.PI });
  }
  return out;
}

export function partAabb(p: ConvexPart): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const v of p.verts) {
    for (let k = 0; k < 3; k++) {
      if (v[k] < min[k]) min[k] = v[k];
      if (v[k] > max[k]) max[k] = v[k];
    }
  }
  return { min, max };
}
