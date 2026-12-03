/**
 * Parametrické 3D bloky elektrickej stanice zložené z konvexných častí.
 *
 * Tvary sú zjednodušené (stĺpy, izolátory, hlavy prístrojov, nádoby) – pre geometrickú kontrolu
 * ochranného priestoru rozhodujú obrysy a výšky zariadení. Rozmery sú parametre objektu.
 * Lokálne súradnice: počiatok = stred podstavy, fázy prístrojov v smere osi X.
 */
import { type ConvexPart, boxPart, cylinderPart, transformPart } from './parts';
import { eulerMatrix } from './vec';

const SEG = 16;
const pos = (x: number | undefined, d: number, min = 1e-3) => (Number.isFinite(x) && (x as number) > min ? (x as number) : d);
const nonneg = (x: number | undefined, d: number) => (Number.isFinite(x) && (x as number) >= 0 ? (x as number) : d);

/** Valec v osi X so stredom v (cx, cy, cz). */
function cylX(r: number, len: number, cx: number, cy: number, cz: number, seg = SEG): ConvexPart {
  return transformPart(cylinderPart(r, len, seg), eulerMatrix(0, 90, 0), [cx - len / 2, cy, cz]);
}

/** Valec v osi Y so stredom v (cx, cy, cz). */
function cylY(r: number, len: number, cx: number, cy: number, cz: number, seg = SEG): ConvexPart {
  return transformPart(cylinderPart(r, len, seg), eulerMatrix(-90, 0, 0), [cx, cy - len / 2, cz]);
}

/** Polohy fáz pozdĺž osi. */
function phaseOffsets(p: Record<string, number>): number[] {
  const n = Math.max(1, Math.min(3, Math.round(p.phases ?? 3)));
  const s = pos(p.phaseSpacing, 2);
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * s);
}

/** Oceľová podpera prístrojov: stĺp (1 fáza) alebo nosník na dvoch stĺpoch (viac fáz). */
function supportFrame(xs: number[], hs: number, depthY = 0.3, yOffsets: number[] = [0]): ConvexPart[] {
  if (hs <= 1e-3) return [];
  const prof = 0.3;
  const parts: ConvexPart[] = [];
  if (xs.length === 1 && yOffsets.length === 1) return [boxPart(prof, Math.max(prof, depthY), hs, xs[0], yOffsets[0])];
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const span = x1 - x0 + prof * 2;
  const beamH = Math.min(0.3, hs * 0.5);
  for (const y of yOffsets) {
    parts.push(boxPart(span, prof, beamH, (x0 + x1) / 2, y, hs - beamH));
    if (hs - beamH > 1e-3) for (const x of [x0 - prof / 2, x1 + prof / 2]) parts.push(boxPart(prof, prof, hs - beamH, x, y));
  }
  return parts;
}

/** Stĺpový prístroj: (nádoba) + izolátor + (hlava). */
function postApparatus(x: number, d: number, h: number, hs: number, insD: number, baseH: number, headH: number): ConvexPart[] {
  const parts: ConvexPart[] = [];
  let z = hs;
  const top = Math.max(z + 0.05, h);
  baseH = Math.min(baseH, Math.max(0, top - z - 0.05));
  if (baseH > 1e-3) {
    parts.push(cylinderPart(d / 2, baseH, SEG, x, 0, z));
    z += baseH;
  }
  headH = Math.min(headH, Math.max(0, top - z - 0.05));
  const insTop = top - headH;
  if (insTop - z > 1e-3) parts.push(cylinderPart(Math.min(insD, d) / 2, insTop - z, SEG, x, 0, z));
  if (headH > 1e-3) parts.push(cylinderPart(d / 2, headH, SEG, x, 0, insTop));
  return parts;
}

export function substationParts(kind: string, w: number, l: number, h: number, p: Record<string, number>): ConvexPart[] | null {
  switch (kind) {
    case 'foundation':
    case 'plinth':
    case 'concreteStructure':
    case 'serviceBuilding':
    case 'substationBuilding':
      return [boxPart(w, l, h)];

    case 'portal': {
      const pr = Math.min(pos(p.profile, 0.5), w / 3);
      const bh = Math.min(pos(p.beamHeight, 0.8), h * 0.5);
      const peak = nonneg(p.peakHeight, 0);
      const xs = [-w / 2 + pr / 2, w / 2 - pr / 2];
      const parts = xs.map((x) => boxPart(pr, l, h - bh, x, 0));
      parts.push(boxPart(w, l, bh, 0, 0, h - bh));
      if (peak > 1e-3) for (const x of xs) parts.push(boxPart(Math.min(0.2, pr), Math.min(0.2, l), peak, x, 0, h));
      return parts;
    }

    case 'supportStructure': {
      const pr = Math.min(pos(p.profile, 0.3), w, l);
      const plate = Math.min(0.05, h * 0.2);
      return [boxPart(pr, pr, h - plate), boxPart(w, l, plate, 0, 0, h - plate)];
    }

    case 'fence': {
      const ps = pos(p.postSize, 0.06);
      const sp = pos(p.postSpacing, 2.5, 0.2);
      const n = Math.max(1, Math.ceil(w / sp - 1e-9));
      const parts: ConvexPart[] = [boxPart(w, Math.min(l, 0.05), h)];
      for (let i = 0; i <= n; i++) {
        const x = Math.min(w / 2 - ps / 2, Math.max(-w / 2 + ps / 2, -w / 2 + (i * w) / n));
        parts.push(boxPart(ps, ps, h, x, 0));
      }
      return parts;
    }

    case 'cableTrench':
    case 'cableShaft':
    case 'cableRoute': {
      const d = nonneg(p.depth, 0.8);
      return [boxPart(w, l, h + d, 0, 0, -d)];
    }

    case 'cableBridge': {
      const th = Math.min(pos(p.trayHeight, 0.15), h * 0.5);
      const cs = Math.min(pos(p.columnSize, 0.25), w / 3);
      const parts = [boxPart(w, l, th, 0, 0, h - th)];
      for (const x of [-w / 2 + cs / 2, w / 2 - cs / 2]) parts.push(boxPart(cs, cs, h - th, x, 0));
      return parts;
    }

    case 'powerTransformer': {
      const th = Math.min(pos(p.tankHeight, 4), h - 0.2);
      const rd = nonneg(p.radiatorDepth, 1);
      const parts: ConvexPart[] = [boxPart(w, l, th)];
      if (rd > 1e-3) for (const s of [-1, 1]) parts.push(boxPart(w * 0.8, rd, th * 0.8, 0, s * (l / 2 + rd / 2), th * 0.1));
      // VN priechodky (3) až po hrot, NN priechodky (3) nižšie
      const hv = h - th, lv = hv * 0.45;
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * Math.min(w / 3.5, 1.6);
        parts.push(cylinderPart(0.15, hv, SEG, x, l * 0.18, th));
        if (lv > 1e-3) parts.push(cylinderPart(0.09, lv, SEG, x * 0.7, -l * 0.25, th));
      }
      if ((p.conservator ?? 1) >= 0.5) {
        const zc = th + Math.min(1.0, hv * 0.4);
        parts.push(cylX(0.4, w * 0.55, -w * 0.1, -l / 2 + 0.45, zc));
        parts.push(boxPart(0.12, 0.12, zc - th, -w * 0.1, -l / 2 + 0.45, th));
      }
      return parts;
    }

    case 'currentTransformer':
    case 'voltageTransformer':
    case 'surgeArrester':
    case 'postInsulator':
    case 'cableSealingEnd': {
      const xs = phaseOffsets(p);
      const hs = Math.min(nonneg(p.supportHeight, 2.5), h - 0.3);
      const insD = pos(p.insulatorDiameter, w * 0.6);
      const baseH = kind === 'voltageTransformer' ? nonneg(p.baseHeight, 0.8) : 0;
      const headH = kind === 'surgeArrester' || kind === 'postInsulator' ? 0 : nonneg(p.headHeight, 0.5);
      const parts = supportFrame(xs, hs);
      for (const x of xs) parts.push(...postApparatus(x, w, h, hs, insD, baseH, headH));
      return parts;
    }

    case 'circuitBreaker': {
      const xs = phaseOffsets(p);
      const hs = Math.min(nonneg(p.supportHeight, 2.5), h - 0.6);
      const hl = nonneg(p.headLength, 1.4);
      const parts = supportFrame(xs, hs);
      for (const x of xs) {
        parts.push(cylinderPart(w / 2, Math.max(0.05, h - 0.35 - hs), SEG, x, 0, hs));
        if (hl > 1e-3) parts.push(cylY(0.17, hl, x, 0, h - 0.17));
        else parts.push(cylinderPart(w / 2, 0.35, SEG, x, 0, h - 0.35));
      }
      // pohon
      parts.push(boxPart(0.8, 0.5, Math.min(1.2, Math.max(0.3, hs - 0.2)), 0, -0.6, 0));
      return parts;
    }

    case 'loadSwitch':
    case 'disconnector':
    case 'fuseSwitch': {
      const xs = phaseOffsets(p);
      const hs = Math.min(nonneg(p.supportHeight, 2.5), h - 0.3);
      const a = pos(p.poleDistance, kind === 'fuseSwitch' ? 0.6 : 2);
      const ys = [-a / 2, a / 2];
      const parts = supportFrame(xs, hs, 0.3, ys);
      const blade = kind === 'fuseSwitch' ? 0.12 : 0.08;
      for (const x of xs) {
        for (const y of ys) parts.push(cylinderPart(w / 2, Math.max(0.05, h - blade - hs), SEG, x, y, hs));
        if (kind === 'fuseSwitch') parts.push(cylY(blade / 2 + 0.02, a, x, 0, h - blade / 2 - 0.02));
        else parts.push(boxPart(blade, a + w, blade, x, 0, h - blade));
      }
      return parts;
    }

    case 'earthingSwitch': {
      const xs = phaseOffsets(p);
      const hs = Math.min(nonneg(p.supportHeight, 2.5), h - 0.2);
      const parts = supportFrame(xs, hs);
      const b = Math.max(0.03, Math.min(w, 0.15));
      for (const x of xs) parts.push(boxPart(b, b, h - hs, x, 0, hs));
      return parts;
    }

    case 'bushing': {
      const r = w / 2;
      const parts = [cylinderPart(r, h, SEG)];
      parts.push(cylinderPart(r * 1.6, Math.min(0.06, h * 0.1), SEG, 0, 0, h * 0.45));
      return parts;
    }

    case 'hvConductor':
    case 'busbar': {
      const d = pos(p.diameter, kind === 'busbar' ? 0.1 : 0.03);
      const n = Math.max(1, Math.min(3, Math.round(p.phases ?? 3)));
      const s = pos(p.phaseSpacing, 2);
      const parts: ConvexPart[] = [];
      for (let i = 0; i < n; i++) parts.push(cylX(d / 2, w, 0, (i - (n - 1) / 2) * s, h, 12));
      return parts;
    }

    case 'lightningMast': {
      const r = w / 2;
      const tip = Math.max(0.01, Math.min(0.02, r));
      return [cylinderPart(r, h * 0.7, 12), cylinderPart(Math.max(tip, r * 0.45), h * 0.25, 12, 0, 0, h * 0.7), cylinderPart(tip, h * 0.05, 8, 0, 0, h * 0.95)];
    }

    case 'freestandingMast': {
      const r = w / 2;
      const tipL = Math.min(2, h * 0.1);
      const body = h - tipL;
      return [
        cylinderPart(r, body * 0.45, 12),
        cylinderPart(r * 0.66, body * 0.35, 12, 0, 0, body * 0.45),
        cylinderPart(r * 0.4, body * 0.2, 12, 0, 0, body * 0.8),
        cylinderPart(Math.min(0.02, r * 0.4), tipL, 8, 0, 0, body),
      ];
    }
  }
  return null;
}
