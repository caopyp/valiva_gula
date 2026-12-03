import { describe, it, expect } from 'vitest';
import { newObject, run, points } from './helpers';
import { KINDS } from '../src/core/model/catalog';
import { objectLocalParts, objectAabb } from '../src/core/geometry/objects';
import { partVolume } from '../src/core/geometry/parts';
import { sampleSubstation } from '../src/state/samples';
import { proposeMasts, rodProtectionRadius, DEFAULT_PROPOSAL_SETTINGS } from '../src/core/rsm/suggest';
import { runRollingSphere } from '../src/core/rsm/engine';
import { STATUS_UNPROTECTED } from '../src/core/rsm/types';
import { parseProject, serializeProject } from '../src/core/io/project';
import { DEFAULT_NORMS, moduleReadiness, mergeNorms, normEditionText } from '../src/core/standards/norms';

describe('knižnica elektrickej stanice', () => {
  it('každý druh objektu má platnú geometriu (konvexné časti s kladným objemom)', () => {
    for (const k of KINDS) {
      const o = newObject(k.kind, [0, 0, 0]);
      const parts = objectLocalParts(o);
      expect(parts.length, k.kind).toBeGreaterThan(0);
      for (const p of parts) {
        expect(p.faces.length, k.kind).toBeGreaterThanOrEqual(4);
        expect(partVolume(p), k.kind).toBeGreaterThan(0);
        for (const v of p.verts) expect(v.every(Number.isFinite), k.kind).toBe(true);
      }
      const b = objectAabb(o);
      // horná hrana zodpovedá zadanej výške (vodiče: os vo výške + polomer)
      expect(b.max[2], k.kind).toBeLessThanOrEqual(o.height + (o.params.peakHeight ?? 0) + (o.params.diameter ?? 0) / 2 + 1e-6);
    }
  });

  it('stožiare sú predvolene zachytávače a nevyhodnocujú sa; základy a káble sa nevyhodnocujú', () => {
    expect(newObject('freestandingMast').naturalAirTermination).toBe(true);
    expect(newObject('freestandingMast').protect).toBe(false);
    expect(newObject('foundation').protect).toBe(false);
    expect(newObject('cableTrench').protect).toBe(false);
    expect(newObject('powerTransformer').protect).toBe(true);
  });

  it('ukážková stanica: výpočet, vyhodnotenie zariadení a uloženie/načítanie projektu', () => {
    const p = sampleSubstation();
    p.calc.sampleSpacing = 1.5;
    p.calc.directionSamples = 96;
    const r = runRollingSphere({ objects: p.objects, lps: p.lps, calc: p.calc, standard: p.standard, meshes: p.meshes });
    expect(r.stats.nPoints).toBeGreaterThan(500);
    // dva stožiare stanicu nechránia celú – niektoré zariadenia sú nechránené
    expect(r.perObject.some((o) => o.unprotected > 0)).toBe(true);
    const back = parseProject(serializeProject({ ...p, result: r }));
    expect(back.mode).toBe('substation');
    expect(back.objects.length).toBe(p.objects.length);
    expect(back.norms.map((n) => n.id)).toEqual(DEFAULT_NORMS.map((n) => n.id));
  });
});

describe('automatický návrh stožiarov (na posúdenie)', () => {
  it('ochranný priestor samostatnej tyče zodpovedá analytickému vzťahu', () => {
    const R = 30, h = 20;
    expect(rodProtectionRadius(R, h, 0)).toBeCloseTo(Math.sqrt(2 * R * h - h * h), 9);
    expect(rodProtectionRadius(R, h, 5)).toBeCloseTo(Math.sqrt(2 * R * h - h * h) - Math.sqrt(2 * R * 5 - 25), 9);
    expect(rodProtectionRadius(R, h, 21)).toBe(-Infinity);
  });

  it('body pokryté návrhom sú po vložení stožiarov chránené (overené výpočtom)', () => {
    const objs = [
      newObject('equipment', [0, 0, 0], { name: 'A', width: 3, length: 2, height: 4 }),
      newObject('equipment', [18, 4, 0], { name: 'B', width: 3, length: 2, height: 5 }),
      newObject('powerTransformer', [8, -10, 0], { name: 'T' }),
    ];
    const opts = { lpsClass: 'II' as const, sampleSpacing: 1, directionSamples: 96 };
    const r = run(objs, [], opts);
    expect(r.stats.nUnprotected).toBeGreaterThan(0);
    const prop = proposeMasts(objs, { ...r.settings }, r, { ...DEFAULT_PROPOSAL_SETTINGS, mastHeight: 18, maxMasts: 4, clearance: 1.5 });
    expect(prop.masts.length).toBeGreaterThan(0);
    expect(prop.coveredPoints).toBeGreaterThan(0);
    // stožiare nestoja v pôdoryse objektov
    for (const m of prop.masts)
      for (const o of objs) {
        const b = objectAabb(o);
        const inside = m.base[0] > b.min[0] - 1.5 && m.base[0] < b.max[0] + 1.5 && m.base[1] > b.min[1] - 1.5 && m.base[1] < b.max[1] + 1.5;
        expect(inside).toBe(false);
      }
    const masts = prop.masts.map((m) => newObject('freestandingMast', m.base, { height: m.height }));
    const r2 = run([...objs, ...masts], [], opts);
    // každý bod, ktorý návrh označil za pokrytý, je po vložení stožiarov chránený
    const before = points(r);
    const after = points(r2).filter((p) => objs.some((o) => o.id === p.obj));
    const covered = before.filter((p) => p.status === STATUS_UNPROTECTED).filter((p) =>
      prop.masts.some((m) => Math.hypot(p.p[0] - m.base[0], p.p[1] - m.base[1]) <= rodProtectionRadius(r.radius, m.height, p.p[2]) - 0.15),
    );
    expect(covered.length).toBeGreaterThan(0);
    for (const c of covered) {
      const q = after.find((a) => Math.hypot(a.p[0] - c.p[0], a.p[1] - c.p[1], a.p[2] - c.p[2]) < 1e-3);
      expect(q?.status, `bod ${c.p.join(';')}`).not.toBe(STATUS_UNPROTECTED);
    }
    expect(r2.stats.nUnprotected).toBeLessThan(r.stats.nUnprotected);
  });
});

describe('databáza noriem', () => {
  it('bez overených podkladov nie je modul vzdialeností ani uzemnenia pripravený', () => {
    const n = mergeNorms(undefined);
    expect(moduleReadiness(n, 'clearances').ready).toBe(false);
    expect(moduleReadiness(n, 'earthing').ready).toBe(false);
    expect(moduleReadiness(n, 'clearances').issues.join(' ')).toMatch(/prázdna/);
  });

  it('označenie vydania so zmenami', () => {
    const r = { ...DEFAULT_NORMS[1], year: '2022', amendments: [{ designation: '/A1', year: '2024', note: '' }] };
    expect(normEditionText(r)).toBe('STN EN IEC 61936-1:2022/A1:2024');
  });
});
