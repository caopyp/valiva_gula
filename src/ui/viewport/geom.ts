import * as THREE from 'three';
import type { ConvexPart } from '../../core/geometry/parts';
import { partEdges, newellNormal } from '../../core/geometry/parts';
import { normalize } from '../../core/geometry/vec';

// os Z smeruje nahor (stavebná konvencia)
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

/** Trojuholníková sieť s plochými normálami z konvexných častí. */
export function partsGeometry(parts: ConvexPart[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    for (const f of p.faces) {
      const pts = f.map((i) => p.verts[i]);
      const n = normalize(newellNormal(pts));
      for (let i = 1; i + 1 < f.length; i++) {
        for (const q of [pts[0], pts[i], pts[i + 1]]) {
          pos.push(q[0], q[1], q[2]);
          nor.push(n[0], n[1], n[2]);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** Ostré hrany (obrysy) častí. */
export function partsEdges(parts: ConvexPart[], angle = 20): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const p of parts) {
    for (const e of partEdges(p)) {
      if (e.angle < angle) continue;
      pos.push(e.a[0], e.a[1], e.a[2], e.b[0], e.b[1], e.b[2]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Valec medzi dvoma bodmi (vodič). */
export function segmentMatrix(a: [number, number, number], b: [number, number, number], radius: number): THREE.Matrix4 {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const m = new THREE.Matrix4();
  m.compose(va.clone().add(vb).multiplyScalar(0.5), q, new THREE.Vector3(radius, Math.max(len, 1e-6), radius));
  return m;
}
