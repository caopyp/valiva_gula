/**
 * Automatický návrh doplnenia zachytávacích stožiarov – NÁVRH NA POSÚDENIE.
 *
 * Pre nechránené kontrolné body z posledného výpočtu hľadá polohy samostatne stojacich stožiarov
 * danej výšky na teréne (mimo pôdorysov objektov). Pokrytie bodu stožiarom sa posudzuje
 * analytickým ochranným priestorom samostatnej tyče metódou valivej gule:
 *
 *     r(y) = √(2Rh' − h'²) − √(2Ry − y²),   h' = min(h, R),   pre y < h'
 *
 * Ochranný priestor samostatného stožiara je postačujúca podmienka: ďalšie objekty a zachytávače
 * môžu ochranu iba zväčšiť (guľa má menej voľných polôh). Body pokryté návrhom budú po vložení
 * stožiarov chránené; skutočné pokrytie (spolupôsobenie stožiarov, iné zachytávače) je spravidla
 * väčšie – overí ho opakovaný výpočet. Návrh nerieši elektrické vzdialenosti, prístupnosť,
 * základy ani statiku – nie je automaticky schváleným normovým riešením.
 */
import type { SceneObject, CalcSettings, Vec3 } from '../model/types';
import type { RsmResult } from './types';
import { STATUS_UNPROTECTED, STATUS_REVIEW } from './types';
import { objectAabb } from '../geometry/objects';

export interface MastProposalSettings {
  /** Výška stožiara (hrot nad terénom) [m]. */
  mastHeight: number;
  /** Najväčší počet navrhovaných stožiarov. */
  maxMasts: number;
  /** Najmenšia vodorovná vzdialenosť päty stožiara od pôdorysu objektov [m]. */
  clearance: number;
  /** Krok mriežky kandidátnych polôh [m] (0 = automaticky). */
  gridStep: number;
  /** Zahrnúť aj body „na preverenie“. */
  includeReview: boolean;
}

export interface ProposedMast {
  /** Päta stožiara (na teréne). */
  base: Vec3;
  height: number;
  /** Počet cieľových bodov, ktoré stožiar pokrýva navyše. */
  covers: number;
}

export interface MastProposal {
  createdAt: string;
  /** Výsledok výpočtu, z ktorého návrh vychádza. */
  resultId: string;
  inputHash: string;
  radius: number;
  settings: MastProposalSettings;
  masts: ProposedMast[];
  targetPoints: number;
  coveredPoints: number;
  /** Body vyššie ako ochranný priestor stožiara zvolenej výšky (návrhom ich nemožno pokryť). */
  tooHigh: number;
  notes: string[];
}

export const DEFAULT_PROPOSAL_SETTINGS: MastProposalSettings = {
  mastHeight: 20,
  maxMasts: 6,
  clearance: 2,
  gridStep: 0,
  includeReview: false,
};

/** Polomer ochranného priestoru samostatnej tyče výšky h vo výške y (nad tou istou rovinou). */
export function rodProtectionRadius(R: number, h: number, y: number): number {
  const hh = Math.min(h, R);
  if (y >= hh || y < 0) return y < 0 ? Math.sqrt(2 * R * hh - hh * hh) : -Infinity;
  return Math.sqrt(2 * R * hh - hh * hh) - Math.sqrt(Math.max(0, 2 * R * y - y * y));
}

export function proposeMasts(
  objects: SceneObject[],
  calc: CalcSettings,
  result: RsmResult,
  settings: MastProposalSettings,
): MastProposal {
  const R = result.radius;
  const g = calc.groundLevel;
  const H = Math.max(1, settings.mastHeight);
  const margin = Math.max(calc.reviewBand, calc.tolerance) + 0.05;
  const P = result.points;
  const targets: Vec3[] = [];
  for (let i = 0; i < P.status.length; i++) {
    const s = P.status[i];
    if (s === STATUS_UNPROTECTED || (settings.includeReview && s === STATUS_REVIEW)) targets.push([P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]]);
  }
  const notes = [
    'Návrh na posúdenie – nie je automaticky schválené normové riešenie.',
    `Stožiare výšky ${H} m na teréne, pokrytie posúdené ochranným priestorom samostatného stožiara (R = ${R} m) s rezervou ${margin.toFixed(2)} m.`,
    'Spolupôsobenie stožiarov a ďalších zachytávačov návrh nezapočítava – skutočné pokrytie overte opakovaným výpočtom.',
    'Polohy overte z hľadiska elektrických a bezpečnostných vzdialeností, prístupových ciest, podzemných sietí, základov a statiky.',
  ];
  const base: MastProposal = {
    createdAt: new Date().toISOString(),
    resultId: result.id,
    inputHash: result.inputHash,
    radius: R,
    settings: { ...settings },
    masts: [],
    targetPoints: targets.length,
    coveredPoints: 0,
    tooHigh: 0,
    notes,
  };
  if (!targets.length) return base;

  const hh = Math.min(H, R);
  const reachable = targets.map((t) => t[2] - g < hh - margin);
  base.tooHigh = reachable.filter((x) => !x).length;

  // oblasť kandidátov: obal vyhodnocovaných objektov a cieľových bodov
  const min: [number, number] = [Infinity, Infinity], max: [number, number] = [-Infinity, -Infinity];
  const footprints: { min: Vec3; max: Vec3 }[] = [];
  for (const o of objects) {
    const b = objectAabb(o);
    footprints.push(b);
    if (o.protect && !o.naturalAirTermination) {
      min[0] = Math.min(min[0], b.min[0]);
      min[1] = Math.min(min[1], b.min[1]);
      max[0] = Math.max(max[0], b.max[0]);
      max[1] = Math.max(max[1], b.max[1]);
    }
  }
  for (const t of targets) {
    min[0] = Math.min(min[0], t[0]);
    min[1] = Math.min(min[1], t[1]);
    max[0] = Math.max(max[0], t[0]);
    max[1] = Math.max(max[1], t[1]);
  }
  const rMax = Math.sqrt(2 * R * hh - hh * hh);
  const ext = Math.max(max[0] - min[0], max[1] - min[1], 1);
  const step = settings.gridStep > 0 ? settings.gridStep : Math.max(0.5, Math.min(R / 8, ext / 40));
  const pad = Math.min(rMax * 0.5, 15);
  const cands: [number, number][] = [];
  for (let x = min[0] - pad; x <= max[0] + pad + 1e-9; x += step) {
    for (let y = min[1] - pad; y <= max[1] + pad + 1e-9; y += step) {
      let ok = true;
      for (const f of footprints) {
        if (x > f.min[0] - settings.clearance && x < f.max[0] + settings.clearance && y > f.min[1] - settings.clearance && y < f.max[1] + settings.clearance) {
          ok = false;
          break;
        }
      }
      if (ok) cands.push([x, y]);
    }
  }

  // priestorové triedenie bodov
  const cell = Math.max(rMax, 1);
  const bins = new Map<string, number[]>();
  targets.forEach((t, i) => {
    if (!reachable[i]) return;
    const k = `${Math.floor(t[0] / cell)},${Math.floor(t[1] / cell)}`;
    const arr = bins.get(k);
    if (arr) arr.push(i);
    else bins.set(k, [i]);
  });
  const cover: number[][] = cands.map(([x, y]) => {
    const out: number[] = [];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of bins.get(`${cx + dx},${cy + dy}`) ?? []) {
          const t = targets[i];
          const r = rodProtectionRadius(R, H, t[2] - g);
          if (Math.hypot(t[0] - x, t[1] - y) <= r - margin) out.push(i);
        }
      }
    return out;
  });

  // hladový výber
  const covered = new Uint8Array(targets.length);
  for (let k = 0; k < settings.maxMasts; k++) {
    let best = -1, bestN = 0;
    for (let c = 0; c < cands.length; c++) {
      let n = 0;
      for (const i of cover[c]) if (!covered[i]) n++;
      if (n > bestN) {
        bestN = n;
        best = c;
      }
    }
    if (best < 0) break;
    for (const i of cover[best]) covered[i] = 1;
    const r3 = (v: number) => Math.round(v * 100) / 100;
    base.masts.push({ base: [r3(cands[best][0]), r3(cands[best][1]), g], height: H, covers: bestN });
  }
  base.coveredPoints = covered.reduce((a, b) => a + b, 0);
  return base;
}
