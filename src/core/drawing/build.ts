import type { SceneObject, LpsElement, SectionDef } from '../model/types';
import { isEarthRole } from '../model/catalog';
import type { SectionData } from '../section/section';
import { sectionPlane, toUV } from '../section/section';
import type { RsmResult } from '../rsm/types';
import { type Drawing, type DItem, COLORS, fmtLevel, fmtLen } from './types';
import { buildScene } from '../geometry/scene';
import { partEdges } from '../geometry/parts';
import type { Vec2, Vec3 } from '../geometry/vec';

const statusColor = (s: number) => (s === 2 ? COLORS.unprotected : s === 1 ? COLORS.review : COLORS.protected);

/** Výkres rezu (REZ A-A). */
export function sectionDrawing(sd: SectionData, opts: { showEval?: boolean } = {}): Drawing {
  const items: DItem[] = [];
  const { min, max } = sd;
  const g = sd.groundV;

  // terén
  if (g != null) {
    items.push({ t: 'line', a: [min[0], g], b: [max[0], g], pen: 'ground' });
    const n = 50;
    const dx = (max[0] - min[0]) / n;
    const h = Math.min(0.4, dx * 0.6);
    for (let i = 0; i < n; i++) {
      const x = min[0] + (i + 0.3) * dx;
      items.push({ t: 'line', a: [x, g], b: [x - h, g - h], pen: 'thin' });
    }
  }
  // pohľad za rezom
  for (const [a, b] of sd.beyond) items.push({ t: 'line', a, b, pen: 'beyond' });
  // rezové plochy
  for (const c of sd.cuts) {
    for (const p of c.polys) items.push({ t: 'poly', pts: p, closed: true, pen: 'cut', fill: c.natural ? '#f4e7a1' : COLORS.cutFill });
  }
  // kontrolné body v rovine rezu
  if (opts.showEval !== false) {
    const sorted = sd.evalPts.slice().sort((a, b) => a.status - b.status);
    for (const e of sorted) items.push({ t: 'mark', c: e.p, size: e.status === 0 ? 0.6 : 1.0, color: statusColor(e.status), shape: 'dot' });
  }
  // valivá guľa
  if (sd.envelope && sd.envelope.length > 1) {
    items.push({ t: 'poly', pts: sd.envelope, closed: false, pen: 'envelope' });
    for (const c of sd.spheres) {
      items.push({ t: 'circle', c, r: sd.radius, pen: 'sphere' });
      items.push({ t: 'mark', c, size: 1.2, color: COLORS.sphere, shape: 'cross' });
    }
  }
  // bleskozvod
  for (const l of sd.lps) {
    const pen = l.kind === 'down' ? 'down' : l.kind === 'earth' ? 'earth' : l.kind === 'support' ? 'thin' : l.inPlane || l.kind === 'rod' ? 'lps' : 'lpsBeyond';
    for (const [a, b] of l.lines) items.push({ t: 'line', a, b, pen });
    for (const p of l.cutPoints) items.push({ t: 'mark', c: p, size: 1.6, color: '#b58900', shape: 'dot' });
    if (l.kind === 'rod' && l.top) {
      items.push({ t: 'mark', c: l.top, size: 1.4, color: '#b58900', shape: 'rod' });
      items.push({ t: 'text', p: l.top, text: l.name, size: 2.2, anchor: 'end', dx: -1.6, dy: 0.6 });
    }
  }
  // výškové kóty
  const levels: { p: Vec2; z: number }[] = [];
  const zOf = (uv: Vec2) => sd.plane.o[2] + uv[1] * sd.plane.v[2] + uv[0] * sd.plane.u[2];
  if (!sd.plane.horizontal) {
    if (g != null) levels.push({ p: [max[0] - (max[0] - min[0]) * 0.04, g], z: zOf([0, g]) });
    for (const c of sd.cuts) {
      let top: Vec2 | null = null;
      for (const p of c.polys) for (const q of p) if (!top || q[1] > top[1] + 1e-6 || (Math.abs(q[1] - top[1]) < 1e-6 && q[0] > top[0])) top = q;
      if (top) levels.push({ p: top, z: zOf(top) });
    }
    for (const l of sd.lps) if (l.kind === 'rod' && l.top) levels.push({ p: l.top, z: zOf(l.top) });
    const used: number[] = [];
    for (const lv of levels.sort((a, b) => b.z - a.z)) {
      if (used.some((z) => Math.abs(z - lv.z) < 0.01)) continue;
      used.push(lv.z);
      items.push({ t: 'level', p: lv.p, text: fmtLevel(lv.z), side: 'right' });
    }
  }
  // kóty – vodorovný reťazec a celková šírka
  const breaks: number[] = [];
  let vTop = -Infinity, uMinAll = Infinity, uMaxAll = -Infinity;
  for (const c of sd.cuts) {
    for (const p of c.polys) {
      let lo = Infinity, hi = -Infinity;
      for (const q of p) {
        lo = Math.min(lo, q[0]);
        hi = Math.max(hi, q[0]);
        vTop = Math.max(vTop, q[1]);
      }
      if (Number.isFinite(lo)) {
        breaks.push(lo, hi);
        uMinAll = Math.min(uMinAll, lo);
        uMaxAll = Math.max(uMaxAll, hi);
      }
    }
  }
  const baseV = g ?? (Number.isFinite(uMinAll) ? Math.min(...sd.cuts.flatMap((c) => c.polys.flatMap((p) => p.map((q) => q[1])))) : 0);
  if (breaks.length >= 2) {
    const b = Array.from(new Set(breaks.map((x) => Math.round(x * 1000) / 1000))).sort((x, y) => x - y);
    const chain: number[] = [];
    for (const x of b) if (chain.length === 0 || x - chain[chain.length - 1] > 0.05) chain.push(x);
    if (chain.length > 2 && chain.length <= 16) {
      for (let i = 0; i + 1 < chain.length; i++)
        items.push({ t: 'dim', a: [chain[i], baseV], b: [chain[i + 1], baseV], offset: -8, text: fmtLen(chain[i + 1] - chain[i]) });
    }
    items.push({ t: 'dim', a: [uMinAll, baseV], b: [uMaxAll, baseV], offset: chain.length > 2 ? -15 : -8, text: fmtLen(uMaxAll - uMinAll) });
    if (!sd.plane.horizontal && g != null && Number.isFinite(vTop) && vTop - g > 0.05) {
      items.push({ t: 'dim', a: [uMinAll, g], b: [uMinAll, vTop], offset: 10, text: fmtLen(vTop - g) });
    }
  }
  const label = sd.def.label;
  return {
    title: `REZ ${label}-${label}`,
    subtitle: sectionSubtitle(sd.def),
    items,
    min,
    max,
    scale: sd.def.pdfScale || 0,
  };
}

export function sectionSubtitle(def: SectionDef): string {
  const g = sectionGeomSubtitle(def);
  return def.name ? `${def.name} – ${g}` : g;
}

function sectionGeomSubtitle(def: SectionDef): string {
  const o = def.origin;
  if (def.kind === 'x') return `rovina x = ${fmtLen(o[0], 3)} m`;
  if (def.kind === 'y') return `rovina y = ${fmtLen(o[1], 3)} m`;
  if (def.kind === 'z') return `vodorovný rez z = ${fmtLen(o[2], 3)} m`;
  return `bod [${o.map((x) => fmtLen(x, 2)).join('; ')}] m, azimut ${def.azimuth}°, sklon ${def.tilt}°`;
}

export interface PlanOptions {
  result?: RsmResult | null;
  sections?: SectionDef[];
  showEval?: boolean;
  /** Objekty v skrytých vrstvách sa vynechajú. */
  visibleObject?: (o: SceneObject) => boolean;
  visibleLps?: (e: LpsElement) => boolean;
}

/** Pôdorys strechy (pohľad zhora). */
export function roofPlanDrawing(objects: SceneObject[], lps: LpsElement[], opts: PlanOptions = {}): Drawing {
  const objs = objects.filter((o) => (opts.visibleObject ? opts.visibleObject(o) : true));
  const els = lps.filter((e) => (opts.visibleLps ? opts.visibleLps(e) : true));
  const scene = buildScene(objs, []);
  const items: DItem[] = [];
  const seen = new Set<string>();
  const min: Vec2 = [Infinity, Infinity];
  const max: Vec2 = [-Infinity, -Infinity];
  const grow = (p: Vec2) => {
    min[0] = Math.min(min[0], p[0]);
    min[1] = Math.min(min[1], p[1]);
    max[0] = Math.max(max[0], p[0]);
    max[1] = Math.max(max[1], p[1]);
  };
  const k = (p: Vec2) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  for (const sp of scene.parts) {
    for (const e of partEdges(sp.part)) {
      if (e.angle < 20) continue;
      const a: Vec2 = [e.a[0], e.a[1]], b: Vec2 = [e.b[0], e.b[1]];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) continue;
      const key = [k(a), k(b)].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ t: 'line', a, b, pen: 'outline' });
      grow(a);
      grow(b);
    }
  }
  // výsledky
  const res = opts.result;
  if (res && opts.showEval !== false) {
    const P = res.points;
    const order = P.status.map((s, i) => [s, i]).sort((a, b) => a[0] - b[0]);
    for (const [s, i] of order) {
      if (P.n[i * 3 + 2] < -0.1) continue;
      items.push({ t: 'mark', c: [P.p[i * 3], P.p[i * 3 + 1]], size: s === 0 ? 0.55 : 0.9, color: statusColor(s), shape: 'dot' });
    }
  }
  // bleskozvod
  for (const e of els) {
    if (e.type === 'rod') {
      const c: Vec2 = [e.base[0], e.base[1]];
      items.push({ t: 'mark', c, size: 2.2, color: '#b58900', shape: 'rod' });
      items.push({ t: 'text', p: c, text: `${e.name} (h=${fmtLen(e.height, 1)} m)`, size: 2, anchor: 'start', dx: 2, dy: -1.5 });
      grow(c);
    } else if (e.type === 'support') {
      items.push({ t: 'mark', c: [e.position[0], e.position[1]], size: 0.9, color: '#555555', shape: 'square' });
    } else {
      const pen = e.role === 'downConductor' ? 'down' : isEarthRole(e.role) ? 'earth' : 'lps';
      for (let i = 0; i + 1 < e.points.length; i++) {
        const a: Vec2 = [e.points[i][0], e.points[i][1]], b: Vec2 = [e.points[i + 1][0], e.points[i + 1][1]];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-4) items.push({ t: 'line', a, b, pen });
        grow(a);
        grow(b);
      }
      if (e.role === 'downConductor' && e.points.length) {
        const top = e.points.reduce((acc, p) => (p[2] > acc[2] ? p : acc), e.points[0]);
        items.push({ t: 'mark', c: [top[0], top[1]], size: 2.2, color: '#b07800', shape: 'down' });
        items.push({ t: 'text', p: [top[0], top[1]], text: e.name, size: 1.8, anchor: 'start', dx: 2, dy: 2.5 });
      }
    }
  }
  if (!Number.isFinite(min[0])) {
    min[0] = -5; min[1] = -5; max[0] = 5; max[1] = 5;
  }
  // výškové údaje objektov
  for (const o of objs) {
    let top = -Infinity, cx = 0, cy = 0;
    const parts = scene.parts.filter((p) => p.objectId === o.id);
    for (const p of parts) {
      top = Math.max(top, p.max[2]);
      cx += (p.min[0] + p.max[0]) / 2 / parts.length;
      cy += (p.min[1] + p.max[1]) / 2 / parts.length;
    }
    if (Number.isFinite(top)) items.push({ t: 'text', p: [cx, cy], text: `${o.name} ${fmtLevel(top)}`, size: 1.8, anchor: 'middle', color: '#444444' });
  }
  // kóty celkových rozmerov
  const ob = { min: [Infinity, Infinity] as Vec2, max: [-Infinity, -Infinity] as Vec2 };
  for (const sp of scene.parts) {
    ob.min[0] = Math.min(ob.min[0], sp.min[0]);
    ob.min[1] = Math.min(ob.min[1], sp.min[1]);
    ob.max[0] = Math.max(ob.max[0], sp.max[0]);
    ob.max[1] = Math.max(ob.max[1], sp.max[1]);
  }
  if (Number.isFinite(ob.min[0])) {
    items.push({ t: 'dim', a: [ob.min[0], ob.min[1]], b: [ob.max[0], ob.min[1]], offset: -10, text: fmtLen(ob.max[0] - ob.min[0]) });
    items.push({ t: 'dim', a: [ob.min[0], ob.min[1]], b: [ob.min[0], ob.max[1]], offset: 10, text: fmtLen(ob.max[1] - ob.min[1]) });
  }
  // stopy rezov
  const pad = Math.max(1, 0.06 * Math.max(max[0] - min[0], max[1] - min[1]));
  for (const s of opts.sections ?? []) {
    const pl = sectionPlane(s);
    if (pl.horizontal) continue;
    const d: Vec2 = [pl.u[0], pl.u[1]];
    const L = Math.hypot(d[0], d[1]);
    if (L < 1e-6) continue;
    d[0] /= L; d[1] /= L;
    // priesečník stopy s obalom
    const o: Vec2 = [pl.o[0], pl.o[1]];
    const ts: number[] = [];
    const bx0 = min[0] - pad, bx1 = max[0] + pad, by0 = min[1] - pad, by1 = max[1] + pad;
    if (Math.abs(d[0]) > 1e-9) ts.push((bx0 - o[0]) / d[0], (bx1 - o[0]) / d[0]);
    if (Math.abs(d[1]) > 1e-9) ts.push((by0 - o[1]) / d[1], (by1 - o[1]) / d[1]);
    const inside = ts.filter((t) => {
      const x = o[0] + d[0] * t, y = o[1] + d[1] * t;
      return x >= bx0 - 1e-6 && x <= bx1 + 1e-6 && y >= by0 - 1e-6 && y <= by1 + 1e-6;
    });
    if (inside.length < 2) continue;
    const t0 = Math.min(...inside), t1 = Math.max(...inside);
    items.push({
      t: 'sectionMark',
      a: [o[0] + d[0] * t0, o[1] + d[1] * t0],
      b: [o[0] + d[0] * t1, o[1] + d[1] * t1],
      label: s.label,
      view: [-pl.n[0], -pl.n[1]],
    });
  }
  return {
    title: 'PÔDORYS STRECHY',
    subtitle: 'pohľad zhora, zachytávacia sústava a vyhodnotenie',
    items,
    min: [min[0] - pad, min[1] - pad],
    max: [max[0] + pad, max[1] + pad],
  };
}

export const toPlanUV = (p: Vec3): Vec2 => [p[0], p[1]];
export { toUV };
