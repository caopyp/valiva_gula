import * as THREE from 'three';
import type { Project, Vec3 } from '../../core/model/types';
import { objectAabb } from '../../core/geometry/objects';
import { buildScene } from '../../core/geometry/scene';
import { DistanceField } from '../../core/rsm/distanceField';
import { dropSphere } from '../../core/rsm/trace';
import { currentRadius } from '../../state/store';
import { isEarthRole } from '../../core/model/catalog';

/** Prístup k rendereru a scéne mimo Reactu (snímky do PDF, ovládanie kamery). */
export const viewportApi: {
  gl?: THREE.WebGLRenderer;
  scene?: THREE.Scene;
  camera?: THREE.Camera;
  controls?: any;
  size?: { width: number; height: number };
} = {};

export function projectBounds(p: Project): { min: Vec3; max: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const grow = (v: Vec3) => {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], v[k]);
      max[k] = Math.max(max[k], v[k]);
    }
  };
  for (const o of p.objects) {
    const b = objectAabb(o);
    grow(b.min);
    grow(b.max);
  }
  for (const e of p.lps) {
    if (e.type === 'rod') {
      grow(e.base);
      grow([e.base[0], e.base[1], e.base[2] + e.height]);
    } else if (e.type === 'support') grow(e.position);
    else if (!isEarthRole(e.role)) e.points.forEach(grow);
  }
  if (!Number.isFinite(min[0])) return { min: [-10, -10, 0], max: [10, 10, 5] };
  return { min, max };
}

export type SnapshotMode = 'model' | 'lps' | 'sphere' | 'result';

const VIEW_DIRS: Record<string, Vec3> = {
  iso: [1, -1.25, 0.9],
  isoBack: [-1, 1.2, 0.9],
  top: [0, -0.0001, 1],
};

/**
 * Vykreslí scénu do obrázka (PNG data URL) v zvolenom režime zobrazenia.
 * Používa samostatnú kameru a render target – pracovný pohľad používateľa sa nemení.
 */
export function snapshot(p: Project, mode: SnapshotMode, opts: { width?: number; height?: number; view?: keyof typeof VIEW_DIRS } = {}): string | null {
  const { gl, scene } = viewportApi;
  if (!gl || !scene) return null;
  const W = opts.width ?? 1800, H = opts.height ?? 1100;
  const { min, max } = projectBounds(p);
  const R = currentRadius(p);
  const temp: THREE.Object3D[] = [];
  const restore: (() => void)[] = [];

  // dočasné gule
  let viewDir: Vec3 | null = null;
  let focus: Vec3 | null = null;
  if (mode === 'sphere') {
    const centers: Vec3[] = [];
    const worst = p.result?.places.find((pl) => pl.status === 2);
    if (worst) {
      // guľa pri najvýznamnejšom nechránenom mieste, pohľad kolmo na smer dotyku
      centers.push(worst.sphereCenter);
      const d = [worst.sphereCenter[0] - worst.touchPoint[0], worst.sphereCenter[1] - worst.touchPoint[1]];
      const L = Math.hypot(d[0], d[1]);
      viewDir = L > 1e-6 ? [-d[1] / L, d[0] / L, 0.45] : [1, -1.25, 0.9];
      focus = worst.touchPoint;
    } else {
      const sc = buildScene(p.objects, p.lps);
      const f = new DistanceField(sc, p.calc.groundLevel);
      const cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2;
      const top = max[2] + 2 * R + 1;
      for (const [x, y] of [[cx, cy], [min[0] - R * 0.2, cy]] as [number, number][]) centers.push([x, y, dropSphere(f, x, y, R, top)]);
      viewDir = [0.25, -1, 0.35];
    }
    for (const c of centers) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(R, 64, 40),
        new THREE.MeshStandardMaterial({ color: '#1f6fd1', transparent: true, opacity: 0.13, depthWrite: false }),
      );
      m.position.set(...c);
      const w = new THREE.LineSegments(
        new THREE.WireframeGeometry(new THREE.SphereGeometry(R, 24, 16)),
        new THREE.LineBasicMaterial({ color: '#1f6fd1', transparent: true, opacity: 0.22 }),
      );
      w.position.set(...c);
      temp.push(m, w);
      if (focus) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.15, R / 120), 16, 12), new THREE.MeshBasicMaterial({ color: '#e02424' }));
        dot.position.set(...focus);
        temp.push(dot);
      }
    }
  }
  for (const t of temp) scene.add(t);

  // viditeľnosť podľa režimu
  scene.traverse((o) => {
    const role = (o.userData?.role as string | undefined) ?? (o.type?.includes('TransformControls') ? 'helper' : undefined);
    if (!role) return;
    let vis = o.visible;
    if (role === 'helper' || role === 'section' || role === 'anim' || role === 'focusSphere') vis = false;
    else if (role === 'result') vis = mode === 'result';
    else if (role === 'structure-mat' && mode === 'lps') {
      const mesh = o as THREE.Mesh;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const prev = { t: mat.transparent, o: mat.opacity, d: mat.depthWrite };
      mat.transparent = true;
      mat.opacity = 0.22;
      mat.depthWrite = false;
      mat.needsUpdate = true;
      restore.push(() => {
        mat.transparent = prev.t;
        mat.opacity = prev.o;
        mat.depthWrite = prev.d;
        mat.needsUpdate = true;
      });
    }
    if (vis !== o.visible) {
      const old = o.visible;
      o.visible = vis;
      restore.push(() => (o.visible = old));
    }
  });

  // kamera
  const dir = new THREE.Vector3(...(viewDir ?? VIEW_DIRS[opts.view ?? 'iso'] ?? VIEW_DIRS.iso)).normalize();
  const ext: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const center = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  if (mode === 'sphere') center.z += Math.min(R * 0.2, ext[2] * 0.6);
  const radius = 0.5 * Math.hypot(...ext) * (mode === 'sphere' ? 1.35 : 1);
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 10000);
  cam.up.set(0, 0, 1);
  const dist = (radius / Math.sin((cam.fov * Math.PI) / 360)) * 1.02;
  cam.position.copy(center).addScaledVector(dir, dist);
  cam.lookAt(center);
  cam.updateProjectionMatrix();

  // vykreslenie do hlavného plátna v cieľovom rozlíšení (zachová farebný priestor aj tónovanie)
  const prevBg = scene.background;
  const prevClip = gl.clippingPlanes;
  const prevRatio = gl.getPixelRatio();
  const prevSize = gl.getSize(new THREE.Vector2());
  scene.background = new THREE.Color('#ffffff');
  gl.clippingPlanes = [];
  gl.setPixelRatio(1);
  gl.setSize(W, H, false);
  gl.render(scene, cam);
  const url = gl.domElement.toDataURL('image/jpeg', 0.92);
  gl.setPixelRatio(prevRatio);
  gl.setSize(prevSize.x, prevSize.y, false);
  scene.background = prevBg;
  gl.clippingPlanes = prevClip;
  for (const t of temp) {
    scene.remove(t);
    (t as THREE.Mesh).geometry?.dispose();
  }
  for (const r of restore) r();
  return url;
}
