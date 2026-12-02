import { describe, it, expect } from 'vitest';
import { run, points, newObject, newRod, newConductor, protectedRadius, sag } from './helpers';
import { STATUS_PROTECTED, STATUS_UNPROTECTED } from '../src/core/rsm/types';

/**
 * Referenčné príklady overené analytickými vzťahmi metódy valivej gule:
 *  – polomer ochrany tyče:  r(y) = √(2Rh − h²) − √(2Ry − y²),
 *  – priehyb gule medzi zachytávačmi vo vzdialenosti d:  p = R − √(R² − (d/2)²).
 */
describe('metóda valivej gule – referenčné príklady', () => {
  it('samostatná tyč na teréne: malý objekt vnútri/mimo analytického polomeru ochrany', () => {
    const R = 45, h = 10, y = 2;
    const rp = protectedRadius(R, h, y); // ≈ 15.92 m
    const rod = newRod([0, 0, 0], h);
    const inside = newObject('box', [rp - 0.6, 0, 0], { width: 0.2, length: 0.2, height: y, name: 'vnútri' });
    const outside = newObject('box', [rp + 0.6, 3, 0], { width: 0.2, length: 0.2, height: y, name: 'mimo' });
    // druhý objekt je pootočený o 3 m v smere y – vzdialenosť od tyče prepočítame
    outside.position = [Math.sqrt((rp + 0.6) ** 2 - 9), 3, 0];
    const r = run([inside, outside], [rod], { lpsClass: 'III', sampleSpacing: 0.1 });
    expect(r.radius).toBe(45);
    const pts = points(r);
    const inPts = pts.filter((p) => p.obj === inside.id && p.p[2] > y - 1e-6);
    const outPts = pts.filter((p) => p.obj === outside.id && p.p[2] > y - 1e-6);
    expect(inPts.length).toBeGreaterThan(0);
    expect(inPts.every((p) => p.status === STATUS_PROTECTED)).toBe(true);
    expect(outPts.some((p) => p.status === STATUS_UNPROTECTED)).toBe(true);
  });

  it('plochá strecha, dve tyče: stred chránený práve vtedy, keď h > p', () => {
    const R = 20; // LPS I
    const d = 12;
    const p = sag(R, d); // ≈ 0.917 m
    for (const [h, expectProtected] of [
      [p + 0.15, true],
      [p - 0.15, false],
    ] as [number, boolean][]) {
      const b = newObject('building', [0, 0, 0], { width: 4, length: 4, height: 6 });
      // budova je malá a obe tyče stoja na strešných „stĺpikoch“ mimo nej – testujeme iba stred
      const rods = [newRod([-d / 2, 0, 6], h), newRod([d / 2, 0, 6], h)];
      const posts = [
        newObject('box', [-d / 2, 0, 0], { width: 0.3, length: 0.3, height: 6, protect: false }),
        newObject('box', [d / 2, 0, 0], { width: 0.3, length: 0.3, height: 6, protect: false }),
      ];
      // body v strede strechy (|x|,|y| ≤ 0.3) – v smere y guľu nezachytáva nič iné ako tyče
      const r = run([b, ...posts], rods, { lpsClass: 'I', sampleSpacing: 0.25, evaluateWalls: false });
      const mid = points(r).filter((q) => q.obj === b.id && q.kind === 0 && Math.abs(q.p[0]) < 0.3 && Math.abs(q.p[1]) < 0.3 && q.p[2] > 5.99);
      expect(mid.length).toBeGreaterThan(0);
      // budova 4×4 m: pri pohľade v smere y je stred chránený iba tyčami, ak je budova úzka
      // – overíme samotný stredový bod analyticky: rozhoduje priehyb v rovine tyčí
      const center = mid.reduce((a, q) => (Math.hypot(q.p[0], q.p[1]) < Math.hypot(a.p[0], a.p[1]) ? q : a), mid[0]);
      if (expectProtected) expect(center.depth).toBeGreaterThan(0.01);
      else expect(center.status).toBe(STATUS_UNPROTECTED);
    }
  });

  it('dve rovnobežné zachytávacie vedenia (rovinná úloha): prienik a hranica ochrany podľa analytiky', () => {
    // dlhý tenký hrebeň pod dvoma rovnobežnými vodičmi vo výške 5 + h, rozstup d
    const R = 30, d = 10, r = 0.004;
    const p = sag(R, d); // ≈ 0.420 m
    for (const h of [1.5, p + 0.08, p - 0.08]) {
      const rib = newObject('box', [0, 0, 0], { width: 0.1, length: 40, height: 5 });
      const wires = [
        newConductor('airTermination', [[-d / 2, -30, 5 + h], [-d / 2, 30, 5 + h]]),
        newConductor('airTermination', [[d / 2, -30, 5 + h], [d / 2, 30, 5 + h]]),
      ];
      const res = run([rib], wires, { lpsClass: 'II', sampleSpacing: 0.05, evaluateWalls: false });
      const top = points(res).filter((q) => q.kind === 0 && q.p[2] > 4.999 && Math.abs(q.p[1]) < 3);
      expect(top.length).toBeGreaterThan(10);
      // guľa dotýkajúca sa temena hrebeňa má stred zvislo nad ním; prienik do vodičov:
      // zachytávače sú vo výpočte zväčšené o toleranciu (0,01 m)
      const expected = (x: number) => R + r + 0.01 - Math.hypot(d / 2 - Math.abs(x), R - h);
      // optimalizácia môže nájsť ešte voľnejšiu polohu (mierny náklon) – nikdy nie horšiu
      for (const q of top) {
        expect(q.depth).toBeLessThanOrEqual(Math.max(0, expected(q.p[0])) + 1e-4);
        expect(q.depth).toBeGreaterThan(Math.max(0, expected(q.p[0])) - 0.01);
      }
      const anyUnprot = top.some((q) => q.status === STATUS_UNPROTECTED);
      expect(anyUnprot).toBe(h < p);
    }
  });

  it('jednoduchá budova s jednou tyčou: stred chránený, rohy strechy nechránené', () => {
    const b = newObject('building', [0, 0, 0], { width: 20, length: 15, height: 8 });
    const rod = newRod([0, 0, 8], 1);
    const r = run([b], [rod], { lpsClass: 'III', sampleSpacing: 0.5 });
    const pts = points(r).filter((q) => q.obj === b.id);
    const roofCenter = pts.filter((q) => q.p[2] > 7.99 && Math.hypot(q.p[0], q.p[1]) < 2);
    expect(roofCenter.every((q) => q.status === STATUS_PROTECTED)).toBe(true);
    const R = 45;
    // vnútorné body plochej strechy sa dajú dotknúť iba dotyčnicovo (stred zvislo nad bodom),
    // preto platí analytický polomer ochrany vzhľadom na rovinu strechy
    const rp = protectedRadius(R, 1, 0); // ≈ 9.43 m
    // body strechy ďalej ako polomer ochrany (+rezerva) musia byť nechránené
    const far = pts.filter((q) => q.kind === 0 && q.p[2] > 7.99 && Math.hypot(q.p[0], q.p[1]) > rp + 0.5);
    expect(far.length).toBeGreaterThan(0);
    expect(far.every((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    // Pri okraji strechy sa guľa opretá o hranu (roh) strechy a hrot tyče prehne až tesne nad
    // strešnú rovinu – skutočná 3D ochrana je preto pri okrajoch menšia ako polomer rp.
    // Body do 6 m od tyče sú chránené s rezervou, do 7 m nie sú nechránené.
    const near6 = pts.filter((q) => q.kind === 0 && q.p[2] > 7.99 && Math.hypot(q.p[0], q.p[1]) < 6);
    expect(near6.length).toBeGreaterThan(100);
    expect(near6.every((q) => q.status === STATUS_PROTECTED)).toBe(true);
    const near7 = pts.filter((q) => q.kind === 0 && q.p[2] > 7.99 && Math.hypot(q.p[0], q.p[1]) < 7);
    expect(near7.every((q) => q.status !== STATUS_UNPROTECTED)).toBe(true);
    // rohy strechy sú nechránené a patria do zisteného nechráneného miesta
    const corners = pts.filter((q) => q.kind === 2 && q.p[2] > 7.99);
    expect(corners.length).toBe(4);
    expect(corners.every((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    expect(r.places.some((pl) => pl.status === STATUS_UNPROTECTED && pl.max[0] > 9.9 && pl.max[1] > 7.4)).toBe(true);
  });

  it('plochá strecha bez zachytávača je celá nechránená, steny nízkej budovy nie', () => {
    const b = newObject('building', [0, 0, 0], { width: 12, length: 8, height: 6 });
    const r = run([b], [], { lpsClass: 'IV', sampleSpacing: 0.5 });
    const pts = points(r);
    const roof = pts.filter((q) => q.kind === 0 && q.n[2] > 0.9);
    expect(roof.every((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    const walls = pts.filter((q) => q.kind === 0 && Math.abs(q.n[2]) < 0.1 && q.p[2] < 5.5);
    expect(walls.every((q) => q.status === STATUS_PROTECTED)).toBe(true);
    expect(r.stats.areaUnprotected).toBeCloseTo(96, 0);
  });

  it('sedlová strecha s hrebeňovým vedením: plochy chránené (R = 45 m)', () => {
    const b = newObject('building', [0, 0, 0], { width: 10, length: 30, height: 6 });
    const roof = newObject('gableRoof', [0, 0, 6], { width: 10, length: 30, height: 4 });
    const ridge = newConductor('ridgeConductor', [[0, -15, 10.15], [0, 15, 10.15]]);
    const r = run([b, roof], [ridge], { lpsClass: 'III', sampleSpacing: 0.5 });
    const mid = points(r).filter((q) => q.obj === roof.id && q.kind === 0 && Math.abs(q.p[1]) < 8 && q.n[2] > 0.3);
    expect(mid.length).toBeGreaterThan(20);
    expect(mid.every((q) => q.status === STATUS_PROTECTED)).toBe(true);
    // bez hrebeňového vedenia je strecha nechránená
    const r2 = run([b, roof], [], { lpsClass: 'III', sampleSpacing: 0.5 });
    const mid2 = points(r2).filter((q) => q.obj === roof.id && q.kind === 0 && Math.abs(q.p[1]) < 8 && q.n[2] > 0.3);
    expect(mid2.some((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
  });

  it('sedlová strecha: široká a plochá strecha – odkvapy pri R = 20 m nie sú chránené hrebeňom', () => {
    const b = newObject('building', [0, 0, 0], { width: 30, length: 30, height: 6 });
    const roof = newObject('gableRoof', [0, 0, 6], { width: 30, length: 30, height: 3 });
    const ridge = newConductor('ridgeConductor', [[0, -15, 9.1], [0, 15, 9.1]]);
    const r = run([b, roof], [ridge], { lpsClass: 'I', sampleSpacing: 0.5 });
    const eaves = points(r).filter((q) => q.obj === roof.id && Math.abs(q.p[1]) < 8 && Math.abs(Math.abs(q.p[0]) - 15) < 0.6);
    expect(eaves.some((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    const nearRidge = points(r).filter((q) => q.obj === roof.id && q.kind === 0 && Math.abs(q.p[1]) < 8 && Math.abs(q.p[0]) < 1.0);
    expect(nearRidge.length).toBeGreaterThan(0);
    expect(nearRidge.every((q) => q.status !== STATUS_UNPROTECTED)).toBe(true);
  });

  it('viac zachytávacích tyčí chráni celú plochú strechu', () => {
    const b = newObject('building', [0, 0, 0], { width: 12, length: 12, height: 5 });
    const rods = [];
    for (const x of [-6, 0, 6]) for (const y of [-6, 0, 6]) rods.push(newRod([x, y, 5], 1.5));
    const r = run([b], rods, { lpsClass: 'III', sampleSpacing: 0.5 });
    const roofPts = points(r).filter((q) => q.p[2] > 4.99 && q.n[2] > 0.3);
    expect(roofPts.every((q) => q.status !== STATUS_UNPROTECTED)).toBe(true);
    // jediná tyč v strede nestačí
    const r1 = run([b], [newRod([0, 0, 5], 1.5)], { lpsClass: 'III', sampleSpacing: 0.5 });
    expect(points(r1).some((q) => q.p[2] > 4.99 && q.status === STATUS_UNPROTECTED)).toBe(true);
  });

  it('technologické zariadenie na streche: bez tyče nechránené, s tyčou chránené', () => {
    const b = newObject('building', [0, 0, 0], { width: 20, length: 20, height: 8 });
    const ac = newObject('acUnit', [3, 2, 8], { width: 1.2, length: 0.8, height: 1.0 });
    const conductors = [
      // obvodové vedenie na atike (zachytáva hrany)
      newConductor('airTermination', [[-10, -10, 8.05], [10, -10, 8.05], [10, 10, 8.05], [-10, 10, 8.05], [-10, -10, 8.05]]),
    ];
    const r0 = run([b, ac], conductors, { lpsClass: 'III', sampleSpacing: 0.25 });
    const acPts0 = points(r0).filter((q) => q.obj === ac.id);
    expect(acPts0.some((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    const rod = newRod([3, 3.2, 8], 2.5);
    const r1 = run([b, ac], [...conductors, rod], { lpsClass: 'III', sampleSpacing: 0.25 });
    const acPts1 = points(r1).filter((q) => q.obj === ac.id);
    expect(acPts1.every((q) => q.status === STATUS_PROTECTED)).toBe(true);
    const sum = r1.perObject.find((o) => o.objectId === ac.id)!;
    expect(sum.unprotected).toBe(0);
  });

  it('fotovoltické panely chránené dvoma tyčami', () => {
    const b = newObject('building', [0, 0, 0], { width: 20, length: 20, height: 6 });
    const pv = newObject('pvArray', [0, 0, 6], { width: 6, length: 4, height: 0.9 });
    const r0 = run([b, pv], [], { lpsClass: 'II', sampleSpacing: 0.25, evaluateWalls: false });
    expect(points(r0).filter((q) => q.obj === pv.id).some((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    const rods = [newRod([-3.6, 0, 6], 3), newRod([3.6, 0, 6], 3)];
    const r1 = run([b, pv], rods, { lpsClass: 'II', sampleSpacing: 0.25, evaluateWalls: false });
    const pvPts = points(r1).filter((q) => q.obj === pv.id);
    expect(pvPts.length).toBeGreaterThan(50);
    expect(pvPts.every((q) => q.status !== STATUS_UNPROTECTED)).toBe(true);
  });

  it('vysoká budova (H > R): steny nad výškou R sú zasiahnuteľné (bočné údery)', () => {
    const b = newObject('building', [0, 0, 0], { width: 10, length: 10, height: 50 });
    const r = run([b], [newRod([0, 0, 50], 2)], { lpsClass: 'I', sampleSpacing: 1 });
    const wall = points(r).filter((q) => q.kind === 0 && Math.abs(q.n[2]) < 0.1);
    expect(wall.filter((q) => q.p[2] > 21).every((q) => q.status === STATUS_UNPROTECTED)).toBe(true);
    // tesne pod výškou R sa guľa ležiaca na teréne k stene priblíži na R − √(R² − Δz²) → oranžová
    expect(wall.filter((q) => q.p[2] < 19).every((q) => q.status !== STATUS_UNPROTECTED)).toBe(true);
    expect(wall.filter((q) => q.p[2] < 15).every((q) => q.status === STATUS_PROTECTED)).toBe(true);
    // bod vo výške 18,5 m: najlepšia poloha gule vyrovná prienik do terénu a do steny
    // 18,5 + 20·s = 20·√(1 − s²)  →  hĺbka = 20 − 20·√(1 − s²)
    let lo = 0, hi = 0.2;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (18.5 + 20 * m < 20 * Math.sqrt(1 - m * m)) lo = m;
      else hi = m;
    }
    const z185 = wall.find((q) => Math.abs(q.p[2] - 18.5) < 1e-6)!;
    expect(z185.depth).toBeCloseTo(20 - 20 * Math.sqrt(1 - lo * lo), 3);
    // bez vyhodnotenia stien
    const r2 = run([b], [newRod([0, 0, 50], 2)], { lpsClass: 'I', sampleSpacing: 1, evaluateWalls: false });
    expect(points(r2).filter((q) => q.kind === 0 && Math.abs(q.n[2]) < 0.1).length).toBe(0);
  });

  it('výsledok je spätne dohľadateľný (parametre, norma, tolerancia)', () => {
    const r = run([newObject('box')], [], { lpsClass: 'II', tolerance: 0.02 });
    expect(r.standardId).toContain('62305-3');
    expect(r.radius).toBe(30);
    expect(r.settings.tolerance).toBe(0.02);
    expect(r.inputHash).toMatch(/^[0-9a-f]{8}$/);
    expect(r.assumptions.length).toBeGreaterThan(3);
  });
});
