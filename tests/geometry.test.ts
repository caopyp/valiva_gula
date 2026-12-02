import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { eulerMatrix, mulMat3 } from '../src/core/geometry/vec';
import { KINDS } from '../src/core/model/catalog';
import { newObject } from '../src/core/model/factory';
import { objectWorldParts } from '../src/core/geometry/objects';
import { partVolume, partPlanes } from '../src/core/geometry/parts';
import { sampleFace } from '../src/core/rsm/sampling';
import { DistanceField } from '../src/core/rsm/distanceField';
import { buildScene } from '../src/core/geometry/scene';

describe('geometria', () => {
  it('Eulerova rotácia sa zhoduje s Three.js (poradie XYZ)', () => {
    const angles: [number, number, number][] = [[10, 20, 30], [-45, 0, 90], [0, 75, -120]];
    for (const [x, y, z] of angles) {
      const m = eulerMatrix(x, y, z);
      const v = new THREE.Vector3(1.3, -0.7, 2.1).applyEuler(new THREE.Euler((x * Math.PI) / 180, (y * Math.PI) / 180, (z * Math.PI) / 180, 'XYZ'));
      const w = mulMat3(m, [1.3, -0.7, 2.1]);
      expect(w[0]).toBeCloseTo(v.x, 10);
      expect(w[1]).toBeCloseTo(v.y, 10);
      expect(w[2]).toBeCloseTo(v.z, 10);
    }
  });

  it('všetky knižničné objekty sú uzavreté konvexné telesá s vonkajšou orientáciou', () => {
    for (const k of KINDS) {
      const o = newObject(k.kind, [3, -2, 1], { rotation: [0, 0, 37] });
      const parts = objectWorldParts(o);
      expect(parts.length, k.kind).toBeGreaterThan(0);
      for (const p of parts) {
        expect(partVolume(p), k.kind).toBeGreaterThan(0);
        // každý vrchol leží na vnútornej strane všetkých rovín (konvexnosť)
        for (const pl of partPlanes(p)) for (const v of p.verts) expect(pl.n[0] * v[0] + pl.n[1] * v[1] + pl.n[2] * v[2] - pl.d).toBeLessThan(1e-6);
      }
    }
  });

  it('objem kvádra a sedlovej strechy zodpovedá rozmerom', () => {
    const b = objectWorldParts(newObject('building', [0, 0, 0], { width: 20, length: 15, height: 8 }));
    expect(partVolume(b[0])).toBeCloseTo(2400, 6);
    const g = objectWorldParts(newObject('gableRoof', [0, 0, 8], { width: 10, length: 20, height: 4 }));
    expect(partVolume(g[0])).toBeCloseTo(0.5 * 10 * 4 * 20, 6);
  });

  it('vzorkovanie plochy zachová plochu', () => {
    const s = sampleFace([[0, 0, 0], [7.3, 0, 0], [7.3, 2.1, 0], [0, 2.1, 0]], 0.5);
    const a = s.reduce((x, y) => x + y.area, 0);
    expect(a).toBeCloseTo(7.3 * 2.1, 8);
    expect(s.length).toBe(15 * 5);
    const t = sampleFace([[0, 0, 0], [4, 0, 0], [0, 3, 0]], 0.5);
    expect(t.reduce((x, y) => x + y.area, 0)).toBeCloseTo(6, 8);
  });

  it('vzdialenostné pole: kváder, tyč a terén', () => {
    const scene = buildScene([newObject('box', [0, 0, 0], { width: 2, length: 2, height: 2 })], [
      { id: 'r', type: 'rod', name: 'r', layerId: 'x', base: [10, 0, 0], height: 5, diameter: 0.02, material: '', interceptor: true },
    ]);
    const f = new DistanceField(scene, 0);
    expect(f.distance(0, 0, 5)).toBeCloseTo(3, 9);
    expect(f.distance(3, 0, 1)).toBeCloseTo(1, 9);
    expect(f.distance(2, 1.0, 1)).toBeCloseTo(1, 9);
    expect(f.distance(10, 2, 3)).toBeCloseTo(1.99, 9);
    expect(f.distance(10, 0, 8)).toBeCloseTo(2.99, 9);
    expect(f.distance(30, 30, 0.7)).toBeCloseTo(0.7, 9);
    // orezanie maxDist
    expect(f.distance(0, 0, 50, 10)).toBe(10);
  });
});
