import type { SceneObject, LpsElement, CalcSettings, MeshDef } from '../model/types';
import type { StandardParams } from '../standards/db';
import { sphereRadiusFor } from '../standards/db';
import { buildScene, type BuiltScene } from '../geometry/scene';
import { type Vec3, fibonacciSphere, orthoBasis, normalize, add, scale, dot, dist } from '../geometry/vec';
import { DistanceField } from './distanceField';
import { sampleScene, type Sample } from './sampling';
import {
  type RsmResult,
  type RsmProgress,
  type UnprotectedPlace,
  type PlaceLocation,
  type ObjectSummary,
  type PointStatus,
  STATUS_PROTECTED,
  STATUS_REVIEW,
  STATUS_UNPROTECTED,
} from './types';
import { APP_VERSION } from '../version';
import { geometryHash } from './hash';

export interface RsmInput {
  objects: SceneObject[];
  lps: LpsElement[];
  calc: CalcSettings;
  standard: StandardParams;
  /** Mrežové sústavy – plochy pokryté mrežou s okom podľa triedy LPS sa posudzujú mrežovou metódou. */
  meshes?: MeshDef[];
}

/** Plochy chránené mrežovou metódou: kľúče „objekt:časť:stena“ a plášte „objekt:časť“. */
export function meshCoveredFaces(input: RsmInput): { faces: Set<string>; sides: Set<string>; used: MeshDef[] } {
  const faces = new Set<string>();
  const sides = new Set<string>();
  const used: MeshDef[] = [];
  const a = input.standard.classes[input.calc.lpsClass]?.meshSize ?? 0;
  const groups = new Set(input.lps.map((e) => (e.type === 'conductor' && e.interceptor ? e.group : undefined)).filter(Boolean) as string[]);
  for (const m of input.meshes ?? []) {
    if (!groups.has(m.id) || !(m.spacing <= a + 1e-9)) continue;
    const oi = input.objects.findIndex((o) => o.id === m.objectId);
    if (oi < 0) continue;
    used.push(m);
    for (const k of m.faces) {
      const [pi, fi] = k.split(':');
      if (fi === 'side') sides.add(`${oi}:${pi}`);
      else faces.add(`${oi}:${pi}:${fi}`);
    }
  }
  return { faces, sides, used };
}

export interface PointEval {
  /** Najväčšia nájdená vôľa f = vzdialenosť stredu gule od prekážok (≤ R). */
  clearance: number;
  center: Vec3;
}

/**
 * Jadro metódy valivej gule pre jeden kontrolný bod P.
 *
 * Bod P je zasiahnuteľný, ak existuje stred gule C, |C − P| = R, taký že guľa s polomerom R
 * so stredom v C neprenikne do žiadneho objektu, zachytávača ani terénu, t. j.
 * dist(C, scéna) ≥ R. Hľadáme max f(C) = dist(C, scéna) cez všetky C na sfére okolo P
 * (hrubé prehľadanie smerov + lokálne spresnenie vzorovým hľadaním na sfére).
 * Prienik (R − max f) ≤ tolerancia ⇒ guľa sa bodu dotkne bez zachytenia ⇒ bod je nechránený.
 */
export class PointEvaluator {
  private dirs: Vec3[];
  private stepInit: number;
  /** Polomer pokrytia smerov hrubého prehľadávania [rad]. */
  readonly coverAngle: number;
  constructor(
    private field: DistanceField,
    private R: number,
    private tol: number,
    directionSamples: number,
    private reviewBand = 0.1,
  ) {
    const n = Math.max(32, Math.round(directionSamples));
    this.dirs = fibonacciSphere(n);
    this.stepInit = Math.sqrt((4 * Math.PI) / n);
    this.coverAngle = coveringAngle(this.dirs) * 1.15;
  }

  private f(P: Vec3, d: Vec3): number {
    const R = this.R;
    return this.field.distance(P[0] + R * d[0], P[1] + R * d[1], P[2] + R * d[2], R + 1e-6);
  }

  /**
   * Funkcia f(C) = dist(C, scéna) je 1-lipschitzovská, preto pre ľubovoľný smer d v uhlovej
   * vzdialenosti ≤ θ od vyhodnoteného smeru d_i platí f(d) ≤ f(d_i) + R·θ. Body, pri ktorých
   * ani táto horná hranica nedosiahne pásmo preverenia, sú chránené s istotou bez spresňovania.
   */
  evaluate(P: Vec3, n: Vec3, isFace: boolean): PointEval {
    const R = this.R;
    const target = R - this.tol;
    const reviewTarget = R - Math.max(this.reviewBand, this.tol);
    const minDot = isFace ? 0 : -0.25;
    const coarseDot = minDot - Math.sin(this.coverAngle);
    const reach = R * this.coverAngle;
    // 1) priamo v smere normály
    const f0 = this.f(P, n);
    if (f0 >= target) return { clearance: f0, center: add(P, scale(n, R)) };
    // 2) hrubé prehľadanie smerov
    const cand: { d: Vec3; f: number }[] = [{ d: n, f: f0 }];
    let bestF = f0, bestD = n;
    for (const d of this.dirs) {
      if (dot(d, n) < coarseDot) continue;
      const f = this.f(P, d);
      if (f >= target) return { clearance: f, center: add(P, scale(d, R)) };
      if (f > bestF) {
        bestF = f;
        bestD = d;
      }
      if (f + reach >= reviewTarget) cand.push({ d, f });
    }
    // 3) istota ochrany – žiadny smer nemôže dosiahnuť pásmo preverenia
    if (bestF + reach < reviewTarget) return { clearance: bestF, center: add(P, scale(bestD, R)) };
    // 4) lokálne spresnenie z najlepších rôznorodých štartov
    cand.sort((a, b) => b.f - a.f);
    const starts: { d: Vec3; f: number }[] = [];
    const minSep = Math.cos(2 * this.coverAngle);
    for (const c of cand) {
      if (c.f + reach < reviewTarget) break;
      if (starts.some((s) => dot(s.d, c.d) > minSep)) continue;
      starts.push(c);
      if (starts.length >= 4) break;
    }
    let best = { d: bestD, f: bestF };
    for (const s of starts) {
      const r = this.refine(P, n, s.d, s.f, minDot, target, reviewTarget);
      if (r.f > best.f) best = r;
      if (best.f >= target) break;
    }
    return { clearance: best.f, center: add(P, scale(best.d, R)) };
  }

  private refine(P: Vec3, n: Vec3, d0: Vec3, f0: number, minDot: number, target: number, reviewTarget: number) {
    let d = d0, f = f0;
    let step = this.stepInit;
    let iter = 0;
    while (step > 2e-5 && iter < 400) {
      iter++;
      // v okolí s polomerom `step` nemožno dosiahnuť pásmo preverenia – ďalšie spresnenie
      // by menilo iba odhad rezervy chráneného bodu
      if (f + this.R * step * 1.05 < reviewTarget && f < reviewTarget - 2 * this.tol) break;
      const [t1, t2] = orthoBasis(d);
      const ts = Math.tan(step);
      let moved = false;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const c = Math.cos(a) * ts, s = Math.sin(a) * ts;
        const dn = normalize([d[0] + c * t1[0] + s * t2[0], d[1] + c * t1[1] + s * t2[1], d[2] + c * t1[2] + s * t2[2]]);
        if (dot(dn, n) < minDot) continue;
        const fn = this.f(P, dn);
        if (fn > f + 1e-12) {
          d = dn;
          f = fn;
          moved = true;
          break;
        }
      }
      if (f >= target) break;
      if (!moved) step *= 0.5;
    }
    return { d, f };
  }
}

/** Empirický polomer pokrytia množiny smerov (najväčšia uhlová vzdialenosť k najbližšiemu smeru). */
export function coveringAngle(dirs: Vec3[]): number {
  const probe = fibonacciSphere(4000);
  let worst = 0;
  for (let i = 0; i < probe.length; i++) {
    // pootočenie sondy, aby sa nezhodovala s mriežkou
    const p = normalize([probe[i][0] + 0.013, probe[i][1] - 0.007, probe[i][2] + 0.011]);
    let best = -1;
    for (const d of dirs) {
      const c = dot(p, d);
      if (c > best) best = c;
    }
    worst = Math.max(worst, Math.acos(Math.min(1, best)));
  }
  return worst;
}

export function defaultAssumptions(calc: CalcSettings, R: number, meshSize?: number, meshUsed = 0): string[] {
  const a = [
    `Terén je uvažovaný ako vodorovná rovina na úrovni z = ${calc.groundLevel.toFixed(3)} m; guľa sa po ňom môže kotúľať.`,
    'Bod povrchu je nechránený, ak existuje poloha valivej gule, ktorá sa ho dotkne a zároveň neprenikne do žiadneho objektu, zachytávača ani terénu.',
    'Zachytávacie tyče a vedenia sú modelované ako valce s polguľovými koncami s polomerom d/2; podpery vedení ako prekážky bez zachytávacej funkcie.',
    'Objekty označené ako náhodná zachytávacia sústava sa uplatňujú ako zachytávače a samy sa nevyhodnocujú – vhodnosť (materiál, hrúbka) overí projektant.',
    `Kontrolné body: plochy v mriežke s rozostupom ${calc.sampleSpacing} m, ostré hrany v rozostupe ${calc.sampleSpacing} m a rohy telies.`,
    `Výpočtová tolerancia ${calc.tolerance} m: guľa, ktorá do stavby prenikne najviac o toleranciu, sa jej dotýka (zásah); guľa, ktorá sa v rámci tolerancie dotýka zachytávača, je ním zachytená. Body na hranici ochrany sú tak označené na preverenie.`,
    `Pásmo na preverenie ${calc.reviewBand} m: chránené body s rezervou menšou ako táto hodnota sú označené oranžovo.`,
    'Chránenosť bodu s veľkou rezervou je preukázaná hornou hranicou vôle (vzdialenosť je 1-lipschitzovská funkcia polohy stredu gule) – zaručená rezerva takých bodov je väčšia ako pásmo preverenia, uvádzaná hodnota je jej horný odhad.',
    `Polomer valivej gule R = ${R} m.`,
    meshUsed > 0
      ? `Plochy pokryté mrežovou sústavou s okom najviac ${meshSize} m (trieda LPS ${calc.lpsClass}) – ${meshUsed} mrež – sa považujú za chránené mrežovou metódou a valivou guľou sa neposudzujú (guľa medzi vodičmi geometricky klesá o p = R − √(R² − (a/2)²)). Hrany, rohy a prvky vyčnievajúce nad mrežu sa posudzujú valivou guľou.`
      : 'Plochy chránené mrežovou sústavou uloženou priamo na povrchu (mrežová metóda) sa touto kontrolou neposudzujú – guľa medzi vodičmi geometricky klesá o hĺbku p = R − √(R² − (a/2)²).',
  ];
  if (!calc.evaluateWalls) a.push('Zvislé steny (bočné údery) sa nevyhodnocujú.');
  return a;
}

/** Spustí výpočet metódou valivej gule. */
export function runRollingSphere(input: RsmInput, onProgress?: (p: RsmProgress) => void): RsmResult {
  const t0 = Date.now();
  const { calc, standard } = input;
  const R = sphereRadiusFor(standard, calc.lpsClass, calc.radiusOverride);
  onProgress?.({ phase: 'príprava', done: 0, total: 1 });
  const scene = buildScene(input.objects, input.lps);
  const field = new DistanceField(scene, calc.groundLevel, { interceptorInflate: calc.tolerance });
  onProgress?.({ phase: 'vzorkovanie', done: 0, total: 1 });
  const samples = sampleScene(scene, calc.sampleSpacing, calc.groundLevel, calc.evaluateWalls);
  const ev = new PointEvaluator(field, R, calc.tolerance, calc.directionSamples, calc.reviewBand);
  const cov = meshCoveredFaces(input);

  const N = samples.length;
  const status = new Array<number>(N);
  const depth = new Array<number>(N);
  const centers = new Array<number>(N * 3);
  const meshIdx: number[] = [];
  for (let i = 0; i < N; i++) {
    const s = samples[i];
    if (s.kind === 0 && s.face != null && cov.used.length) {
      const sp = scene.parts[s.partIndex];
      const k = `${sp.objectIndex}:${sp.localPart}`;
      if (cov.faces.has(`${k}:${s.face}`) || (Math.abs(s.n[2]) < 0.3 && cov.sides.has(k))) {
        status[i] = STATUS_PROTECTED;
        depth[i] = R;
        centers[i * 3] = s.p[0] + s.n[0] * R;
        centers[i * 3 + 1] = s.p[1] + s.n[1] * R;
        centers[i * 3 + 2] = s.p[2] + s.n[2] * R;
        meshIdx.push(i);
        continue;
      }
    }
    const r = ev.evaluate(s.p, s.n, s.kind === 0);
    const dep = Math.max(0, R - r.clearance);
    depth[i] = dep;
    status[i] = dep <= calc.tolerance ? STATUS_UNPROTECTED : dep <= calc.reviewBand ? STATUS_REVIEW : STATUS_PROTECTED;
    centers[i * 3] = r.center[0];
    centers[i * 3 + 1] = r.center[1];
    centers[i * 3 + 2] = r.center[2];
    if (onProgress && (i % 100 === 0 || i === N - 1)) onProgress({ phase: 'výpočet', done: i + 1, total: N });
  }
  onProgress?.({ phase: 'vyhodnotenie', done: 0, total: 1 });
  const res = assembleResult(input, scene, samples, status, depth, centers, R, Date.now() - t0, field.queries);
  if (meshIdx.length) {
    res.points.mesh = meshIdx;
    res.stats.nMesh = meshIdx.length;
  }
  res.assumptions = defaultAssumptions(calc, R, input.standard.classes[calc.lpsClass]?.meshSize, cov.used.length);
  return res;
}

function assembleResult(
  input: RsmInput,
  _scene: BuiltScene,
  samples: Sample[],
  status: number[],
  depth: number[],
  centers: number[],
  R: number,
  durationMs: number,
  queries: number,
): RsmResult {
  const objs = input.objects;
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  const pts = {
    p: [] as number[],
    n: [] as number[],
    kind: [] as number[],
    obj: [] as number[],
    area: [] as number[],
    status: [] as number[],
    depth: [] as number[],
    c: [] as number[],
  };
  samples.forEach((s, i) => {
    pts.p.push(r4(s.p[0]), r4(s.p[1]), r4(s.p[2]));
    pts.n.push(r3(s.n[0]), r3(s.n[1]), r3(s.n[2]));
    pts.kind.push(s.kind);
    pts.obj.push(s.objectIndex);
    pts.area.push(r4(s.area));
    pts.status.push(status[i]);
    pts.depth.push(r4(depth[i]));
    pts.c.push(r3(centers[i * 3]), r3(centers[i * 3 + 1]), r3(centers[i * 3 + 2]));
  });

  // súhrn podľa objektov
  const perObject: ObjectSummary[] = objs.map((o) => ({
    objectId: o.id,
    objectName: o.name,
    points: 0,
    protectedPts: 0,
    review: 0,
    unprotected: 0,
    area: 0,
    areaUnprotected: 0,
  }));
  let areaTotal = 0, areaUnprot = 0, areaReview = 0, nP = 0, nR = 0, nU = 0;
  samples.forEach((s, i) => {
    const po = perObject[s.objectIndex];
    po.points++;
    po.area += s.area;
    areaTotal += s.area;
    if (status[i] === STATUS_UNPROTECTED) {
      po.unprotected++;
      po.areaUnprotected += s.area;
      areaUnprot += s.area;
      nU++;
    } else if (status[i] === STATUS_REVIEW) {
      po.review++;
      areaReview += s.area;
      nR++;
    } else {
      po.protectedPts++;
      nP++;
    }
  });

  const places = clusterPlaces(samples, status, depth, centers, objs, input.calc.sampleSpacing);

  return {
    id: `res-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    method: 'rolling-sphere',
    inputHash: geometryHash(input.objects, input.lps, input.calc, R, input.meshes, input.standard.classes[input.calc.lpsClass]?.meshSize),
    standardId: input.standard.id,
    standardEdition: input.standard.edition,
    lpsClass: input.calc.lpsClass,
    radius: R,
    settings: { ...input.calc },
    stats: {
      nPoints: samples.length,
      nProtected: nP,
      nReview: nR,
      nUnprotected: nU,
      areaTotal: r3(areaTotal),
      areaUnprotected: r3(areaUnprot),
      areaReview: r3(areaReview),
      durationMs,
      distanceQueries: queries,
    },
    objectIds: objs.map((o) => o.id),
    objectNames: objs.map((o) => o.name),
    points: pts,
    places,
    perObject: perObject.filter((p) => p.points > 0).map((p) => ({ ...p, area: r3(p.area), areaUnprotected: r3(p.areaUnprotected) })),
    assumptions: defaultAssumptions(input.calc, R),
  };
}

/** Zhlukovanie susedných nechránených (resp. preverovaných) bodov do „miest“. */
export function clusterPlaces(
  samples: Sample[],
  status: number[],
  depth: number[],
  centers: number[],
  objs: SceneObject[],
  spacing: number,
): UnprotectedPlace[] {
  const link = 1.6 * Math.max(0.02, spacing);
  const places: UnprotectedPlace[] = [];
  for (const st of [STATUS_UNPROTECTED, STATUS_REVIEW] as PointStatus[]) {
    const idx: number[] = [];
    samples.forEach((_, i) => {
      if (status[i] === st) idx.push(i);
    });
    if (idx.length === 0) continue;
    const parent = new Map<number, number>();
    const find = (a: number): number => {
      let r = a;
      while (parent.get(r)! !== r) r = parent.get(r)!;
      let x = a;
      while (parent.get(x)! !== r) {
        const nx = parent.get(x)!;
        parent.set(x, r);
        x = nx;
      }
      return r;
    };
    for (const i of idx) parent.set(i, i);
    const grid = new Map<string, number[]>();
    const key = (p: Vec3) => `${Math.floor(p[0] / link)},${Math.floor(p[1] / link)},${Math.floor(p[2] / link)}`;
    for (const i of idx) {
      const k = key(samples[i].p);
      const g = grid.get(k);
      if (g) g.push(i);
      else grid.set(k, [i]);
    }
    for (const i of idx) {
      const p = samples[i].p;
      const cx = Math.floor(p[0] / link), cy = Math.floor(p[1] / link), cz = Math.floor(p[2] / link);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const g = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!g) continue;
            for (const j of g) {
              if (j <= i) continue;
              if (samples[j].objectIndex !== samples[i].objectIndex) continue;
              if (dist(p, samples[j].p) <= link) {
                const a = find(i), b = find(j);
                if (a !== b) parent.set(a, b);
              }
            }
          }
    }
    const groups = new Map<number, number[]>();
    for (const i of idx) {
      const r = find(i);
      const g = groups.get(r);
      if (g) g.push(i);
      else groups.set(r, [i]);
    }
    const list: UnprotectedPlace[] = [];
    for (const g of groups.values()) {
      const min: Vec3 = [Infinity, Infinity, Infinity];
      const max: Vec3 = [-Infinity, -Infinity, -Infinity];
      const c: Vec3 = [0, 0, 0];
      let area = 0, edgeLength = 0, worst = g[0];
      let nFace = 0, nEdge = 0, nCorner = 0;
      let nAvg: Vec3 = [0, 0, 0];
      for (const i of g) {
        const p = samples[i].p;
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], p[k]);
          max[k] = Math.max(max[k], p[k]);
          c[k] += p[k] / g.length;
        }
        area += samples[i].area;
        edgeLength += samples[i].len ?? 0;
        if (depth[i] < depth[worst] || (depth[i] === depth[worst] && p[2] > samples[worst].p[2])) worst = i;
        if (samples[i].kind === 0) {
          nFace++;
          nAvg = add(nAvg, samples[i].n);
        } else if (samples[i].kind === 1) nEdge++;
        else nCorner++;
      }
      let location: PlaceLocation;
      if (nFace > 0) {
        const nz = normalize(nAvg)[2];
        location = nz > 0.9 ? 'plocha strechy' : nz > 0.3 ? 'šikmá plocha' : nz > -0.3 ? 'stena' : 'spodná plocha';
      } else location = nEdge >= nCorner ? 'hrana' : 'roh';
      const o = objs[samples[g[0]].objectIndex];
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      list.push({
        id: '',
        status: st,
        objectId: o?.id ?? '',
        objectName: o?.name ?? '',
        location,
        count: g.length,
        area: r3(area),
        edgeLength: r3(edgeLength),
        centroid: c.map(r3) as Vec3,
        min: min.map(r3) as Vec3,
        max: max.map(r3) as Vec3,
        worstDepth: r3(depth[worst]),
        sphereCenter: [r3(centers[worst * 3]), r3(centers[worst * 3 + 1]), r3(centers[worst * 3 + 2])],
        touchPoint: samples[worst].p.map(r3) as Vec3,
      });
    }
    list.sort((a, b) => b.area - a.area || b.edgeLength - a.edgeLength || b.count - a.count || b.max[2] - a.max[2]);
    list.forEach((pl, i) => (pl.id = `${st === STATUS_UNPROTECTED ? 'N' : 'P'}${i + 1}`));
    places.push(...list);
  }
  return places;
}
