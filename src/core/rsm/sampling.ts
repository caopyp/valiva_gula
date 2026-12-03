import type { BuiltScene, ScenePart } from '../geometry/scene';
import { insidePart } from '../geometry/scene';
import { newellNormal, partEdges } from '../geometry/parts';
import { type Vec3, add, sub, scale, dot, cross, normalize, len, addScaled } from '../geometry/vec';
import type { PointKind } from './types';

export interface Sample {
  p: Vec3;
  n: Vec3;
  kind: PointKind;
  partIndex: number;
  objectIndex: number;
  area: number;
  /** Dĺžka úseku hrany, ktorý bod reprezentuje [m] (len pre hrany). */
  len?: number;
  /** Index steny v rámci časti (len pre body plôch). */
  face?: number;
}

const SHARP_DEG = 20;
const BURY_EPS = 1e-3;

/**
 * Rozmiestni kontrolné body na povrchoch vyhodnocovaných objektov:
 * – plochy: pravidelná mriežka s rozostupom `spacing` v rovine steny,
 * – ostré hrany: body v rozostupe `spacing`,
 * – rohy: vrcholy, kde sa stretávajú nekolineárne ostré hrany.
 * Body zakryté iným telesom (alebo pod terénom) sa vynechajú.
 */
export function sampleScene(
  scene: BuiltScene,
  spacing: number,
  groundZ: number,
  evaluateWalls: boolean,
): Sample[] {
  const s = Math.max(0.02, spacing);
  const out: Sample[] = [];
  scene.parts.forEach((sp, partIndex) => {
    if (!sp.evaluate) return;
    const accept = (p: Vec3, n: Vec3, kind: PointKind, area: number, segLen = 0, face?: number) => {
      if (!evaluateWalls && n[2] < 0.1) return;
      const q = addScaled(p, n, BURY_EPS);
      if (q[2] < groundZ - 1e-9) return;
      if (isBuried(scene.parts, partIndex, q)) return;
      out.push({ p, n, kind, partIndex, objectIndex: sp.objectIndex, area, len: segLen, face });
    };
    // plochy
    sp.part.faces.forEach((f, fi) => {
      const pts = f.map((i) => sp.part.verts[i]);
      for (const smp of sampleFace(pts, s)) accept(smp.p, smp.n, 0, smp.area, 0, fi);
    });
    // hrany
    const edges = partEdges(sp.part).filter((e) => e.angle > SHARP_DEG);
    for (const e of edges) {
      const L = len(sub(e.b, e.a));
      const n = normalize(add(e.n1, e.n2));
      const cnt = Math.max(1, Math.ceil(L / s));
      for (let i = 0; i < cnt; i++) {
        const t = (i + 0.5) / cnt;
        accept(add(e.a, scale(sub(e.b, e.a), t)), n, 1, 0, L / cnt);
      }
    }
    // rohy
    sp.part.verts.forEach((v, vi) => {
      const inc = edges.filter((e) => sameV(e.a, v) || sameV(e.b, v));
      if (inc.length < 2) return;
      const dirs = inc.map((e) => normalize(sameV(e.a, v) ? sub(e.b, e.a) : sub(e.a, e.b)));
      let corner = false;
      for (let i = 0; i < dirs.length && !corner; i++)
        for (let j = i + 1; j < dirs.length; j++) if (Math.abs(dot(dirs[i], dirs[j])) < 0.95) corner = true;
      if (!corner) return;
      let n: Vec3 = [0, 0, 0];
      sp.part.faces.forEach((f, fi) => {
        if (f.includes(vi)) n = add(n, sp.planes[fi].n);
      });
      accept(v, normalize(n), 2, 0);
    });
  });
  return out;
}

const sameV = (a: Vec3, b: Vec3) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9;

function isBuried(parts: ScenePart[], own: number, q: Vec3): boolean {
  for (let i = 0; i < parts.length; i++) {
    if (i === own) continue;
    if (insidePart(parts[i], q, 1e-9)) return true;
  }
  return false;
}

/** Mriežkové vzorkovanie konvexného polygónu; plochy vzoriek sa dorovnajú na skutočnú plochu. */
export function sampleFace(pts: Vec3[], s: number): { p: Vec3; n: Vec3; area: number }[] {
  const nn = newellNormal(pts);
  const area = len(nn) / 2;
  if (area < 1e-10) return [];
  const n = normalize(nn);
  // os u pozdĺž najdlhšej hrany
  let best = 0, u: Vec3 = [1, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const e = sub(pts[(i + 1) % pts.length], pts[i]);
    const l = len(e);
    if (l > best) {
      best = l;
      u = scale(e, 1 / l);
    }
  }
  const v = cross(n, u);
  const o = pts[0];
  const uv = pts.map((p) => [dot(sub(p, o), u), dot(sub(p, o), v)] as [number, number]);
  let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity;
  for (const [a, b] of uv) {
    umin = Math.min(umin, a);
    umax = Math.max(umax, a);
    vmin = Math.min(vmin, b);
    vmax = Math.max(vmax, b);
  }
  const nu = Math.max(1, Math.ceil((umax - umin) / s - 1e-9));
  const nv = Math.max(1, Math.ceil((vmax - vmin) / s - 1e-9));
  const du = (umax - umin) / nu, dv = (vmax - vmin) / nv;
  const res: { p: Vec3; n: Vec3; area: number }[] = [];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = umin + (i + 0.5) * du, b = vmin + (j + 0.5) * dv;
      if (!inConvex2(uv, a, b)) continue;
      res.push({ p: add(o, add(scale(u, a), scale(v, b))), n, area: du * dv });
    }
  }
  if (res.length === 0) {
    const c = pts.reduce<Vec3>((acc, p) => add(acc, scale(p, 1 / pts.length)), [0, 0, 0]);
    return [{ p: c, n, area }];
  }
  const sum = res.reduce((acc, r) => acc + r.area, 0);
  for (const r of res) r.area *= area / sum;
  return res;
}

function inConvex2(poly: [number, number][], x: number, y: number): boolean {
  // orientácia polygónu v (u, v) je kladná (normála n = u × v)
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < -1e-12) return false;
  }
  return true;
}
