import { describe, it, expect } from 'vitest';
import { newObject, newRod, newConductor } from './helpers';
import { newSection } from '../src/core/model/factory';
import { computeSection, cutConvexPart, sectionPlane } from '../src/core/section/section';
import { sectionDrawing, roofPlanDrawing } from '../src/core/drawing/build';
import { objectWorldParts } from '../src/core/geometry/objects';
import { run } from './helpers';

const area = (p: [number, number][]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
};

describe('rezy', () => {
  it('zvislý rez X kvádrom: obdĺžnik so správnymi rozmermi a polohou', () => {
    const b = newObject('building', [2, 3, 0], { width: 20, length: 15, height: 8 });
    const s = newSection('x', [5, 0, 0], []);
    const sd = computeSection({ ...s, showSphere: false }, [b], [], { radius: 30, groundLevel: 0 });
    expect(sd.cuts.length).toBe(1);
    const poly = sd.cuts[0].polys[0];
    expect(area(poly)).toBeCloseTo(15 * 8, 6);
    const us = poly.map((p) => p[0]), vs = poly.map((p) => p[1]);
    // os u = +y, os v = +z
    expect(Math.min(...us)).toBeCloseTo(3 - 7.5, 6);
    expect(Math.max(...us)).toBeCloseTo(3 + 7.5, 6);
    expect(Math.min(...vs)).toBeCloseTo(0, 6);
    expect(Math.max(...vs)).toBeCloseTo(8, 6);
    expect(sd.groundV).toBeCloseTo(0, 9);
  });

  it('vodorovný rez Z valcom: mnohouholník s plochou ≈ πr²', () => {
    const c = newObject('cylinder', [0, 0, 0], { width: 4, length: 4, height: 6, params: { segments: 64 } });
    const s = newSection('z', [0, 0, 3], []);
    const sd = computeSection(s, [c], [], { radius: 30, groundLevel: 0 });
    expect(sd.plane.horizontal).toBe(true);
    expect(area(sd.cuts[0].polys[0])).toBeCloseTo(64 / 2 * 4 * Math.sin((2 * Math.PI) / 64), 6);
    expect(sd.envelope).toBeNull();
  });

  it('šikmý rez sedlovou strechou dáva uzavretý konvexný obrys', () => {
    const r = newObject('gableRoof', [0, 0, 6], { width: 10, length: 20, height: 4 });
    const s = { ...newSection('custom', [0, 0, 7], []), azimuth: 30, tilt: 20 };
    const pl = sectionPlane(s);
    const poly = cutConvexPart(objectWorldParts(r)[0], pl);
    expect(poly).not.toBeNull();
    expect(poly!.length).toBeGreaterThanOrEqual(3);
    expect(area(poly!)).toBeGreaterThan(1);
  });

  it('rez zobrazuje vodiče: prerezaný vodič ako bod, vodič v rovine ako čiaru', () => {
    const b = newObject('building', [0, 0, 0], { width: 10, length: 10, height: 5 });
    const across = newConductor('airTermination', [[-5, 0, 5.1], [5, 0, 5.1]]);
    const along = newConductor('airTermination', [[0, -5, 5.1], [0, 5, 5.1]]);
    const s = newSection('x', [0, 0, 0], []);
    const sd = computeSection({ ...s, showSphere: false }, [b], [across, along], { radius: 30, groundLevel: 0 });
    const a = sd.lps.find((l) => l.id === across.id)!;
    const l = sd.lps.find((x) => x.id === along.id)!;
    expect(a.cutPoints.length).toBe(1);
    expect(a.cutPoints[0][1]).toBeCloseTo(5.1, 9);
    expect(l.inPlane).toBe(true);
  });

  it('obálka valivej gule v reze okolo samostatnej tyče zodpovedá analytike', () => {
    const R = 30, h = 12;
    const rod = newRod([0, 0, 0], h);
    const s = newSection('x', [0, 0, 0], []);
    const sd = computeSection({ ...s, viewDepth: 0 }, [], [rod], { radius: R, groundLevel: 0, envelopeStep: 0.05 });
    expect(sd.envelope).not.toBeNull();
    const d = Math.sqrt(2 * R * h - h * h); // vzdialenosť dotyku gule s terénom
    for (const x of [2, 4, 6, -5]) {
      const e = sd.envelope!.reduce((a, q) => (Math.abs(q[0] - x) < Math.abs(a[0] - x) ? q : a));
      const expected = R - Math.sqrt(R * R - (d - Math.abs(e[0])) ** 2);
      expect(e[1]).toBeCloseTo(expected, 1);
    }
    // krajný bod zobrazenej obálky tiež leží na analytickom oblúku
    const far = sd.envelope!.reduce((a, q) => (q[0] > a[0] ? q : a));
    expect(far[1]).toBeCloseTo(R - Math.sqrt(R * R - (d - far[0]) ** 2), 1);
  });

  it('výkres rezu a pôdorysu obsahuje kóty a označenie', () => {
    const b = newObject('building', [0, 0, 0], { width: 20, length: 15, height: 8 });
    const rod = newRod([0, 0, 8], 2);
    const res = run([b], [rod], { sampleSpacing: 1 });
    const s = newSection('y', [0, 0, 0], []);
    const sd = computeSection(s, [b], [rod], { radius: res.radius, groundLevel: 0, result: res });
    const d = sectionDrawing(sd);
    expect(d.title).toBe('REZ A-A');
    expect(d.items.some((i) => i.t === 'dim')).toBe(true);
    expect(d.items.some((i) => i.t === 'level' && i.text === '+8,000')).toBe(true);
    expect(sd.evalPts.length).toBeGreaterThan(0);
    const plan = roofPlanDrawing([b], [rod], { sections: [s], result: res });
    expect(plan.items.some((i) => i.t === 'sectionMark')).toBe(true);
    expect(plan.items.filter((i) => i.t === 'dim').length).toBe(2);
  });
});
