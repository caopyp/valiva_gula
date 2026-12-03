import { useMemo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree, useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useStore, layerVisible, currentRadius } from '../../state/store';
import { sectionPlane } from '../../core/section/section';
import { projectBounds, viewportApi } from './api';
import { buildScene } from '../../core/geometry/scene';
import { DistanceField } from '../../core/rsm/distanceField';
import { rollingPath } from '../../core/rsm/trace';
import { geometryHash } from '../../core/rsm/hash';
import type { Vec3 } from '../../core/model/types';

const STATUS_COLORS = [new THREE.Color('#2e9e44'), new THREE.Color('#f28c00'), new THREE.Color('#e02424')];

// --------------------------------------------------------------- body vyhodnotenia
export function ResultPoints() {
  const result = useStore((s) => s.project.result);
  const show = useStore((s) => s.show);
  const project = useStore((s) => s.project);
  const hiddenObj = useMemo(() => {
    const set = new Set<number>();
    if (!result) return set;
    result.objectIds.forEach((id, i) => {
      const o = project.objects.find((x) => x.id === id);
      if (!o || !layerVisible(project, o.layerId)) set.add(i);
    });
    return set;
  }, [result, project]);
  const mesh = useMemo(() => {
    if (!result || !show.results) return null;
    const P = result.points;
    const idx: number[] = [];
    for (let i = 0; i < P.status.length; i++) {
      if (!show.protectedPts && P.status[i] === 0) continue;
      if (hiddenObj.has(P.obj[i])) continue;
      idx.push(i);
    }
    if (!idx.length) return null;
    const s = result.settings.sampleSpacing;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const im = new THREE.InstancedMesh(geo, mat, idx.length);
    const meshSet = new Set(P.mesh ?? []);
    const meshColor = new THREE.Color('#7cc98a');
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const z = new THREE.Vector3(0, 0, 1);
    const n = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const sc = new THREE.Vector3();
    idx.forEach((i, k) => {
      n.set(P.n[i * 3], P.n[i * 3 + 1], P.n[i * 3 + 2]).normalize();
      q.setFromUnitVectors(z, n);
      pos.set(P.p[i * 3], P.p[i * 3 + 1], P.p[i * 3 + 2]).addScaledVector(n, 0.012);
      const size = P.kind[i] === 0 ? s * 0.92 : s * 0.45;
      sc.set(size, size, 1);
      m.compose(pos, q, sc);
      im.setMatrixAt(k, m);
      im.setColorAt(k, meshSet.has(i) ? meshColor : STATUS_COLORS[P.status[i]] ?? STATUS_COLORS[0]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.userData.role = 'result';
    im.raycast = () => {};
    return im;
  }, [result, show.results, show.protectedPts, hiddenObj]);
  useEffect(() => () => {
    mesh?.geometry.dispose();
    (mesh?.material as THREE.Material | undefined)?.dispose();
  }, [mesh]);
  return mesh ? <primitive object={mesh} /> : null;
}

// --------------------------------------------------------------- valivá guľa pri vybranom mieste
const sphereGeo = new THREE.SphereGeometry(1, 48, 32);
const sphereWire = new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 24, 16));

function SphereMesh({ c, R, role, opacity = 0.17 }: { c: Vec3; R: number; role: string; opacity?: number }) {
  return (
    <group position={c} userData={{ role }}>
      <mesh geometry={sphereGeo} scale={R} raycast={() => {}}>
        <meshStandardMaterial color="#1f6fd1" transparent opacity={opacity} depthWrite={false} />
      </mesh>
      <lineSegments geometry={sphereWire} scale={R} raycast={() => {}}>
        <lineBasicMaterial color="#1f6fd1" transparent opacity={0.3} />
      </lineSegments>
    </group>
  );
}

export function FocusSphere() {
  const result = useStore((s) => s.project.result);
  const placeId = useStore((s) => s.focusPlaceId);
  const show = useStore((s) => s.show.spheres);
  if (!result || !placeId || !show) return null;
  const pl = result.places.find((p) => p.id === placeId);
  if (!pl) return null;
  return (
    <group userData={{ role: 'focusSphere' }}>
      <SphereMesh c={pl.sphereCenter} R={result.radius} role="focusSphere" />
      <mesh position={pl.touchPoint} scale={Math.max(0.12, result.radius / 150)} geometry={sphereGeo} raycast={() => {}}>
        <meshBasicMaterial color="#e02424" depthTest={false} />
      </mesh>
      <Html zIndexRange={[20, 0]} position={pl.touchPoint} className="label3d label-red" center style={{ transform: 'translateY(-22px)' }}>
        {pl.id}
      </Html>
    </group>
  );
}

// --------------------------------------------------------------- animácia valivej gule
export function AnimationSphere() {
  const playing = useStore((s) => s.animation.playing);
  const speed = useStore((s) => s.animation.speed);
  const project = useStore((s) => s.project);
  const R = currentRadius(project);
  const hash = geometryHash(project.objects, project.lps, project.calc, R);
  const path = useMemo(() => {
    if (!playing) return null;
    const sc = buildScene(project.objects, project.lps);
    const f = new DistanceField(sc, project.calc.groundLevel);
    const { min, max } = projectBounds(project);
    return rollingPath(f, min, max, R);
  }, [playing, hash]); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!path || !ref.current) return;
    t.current = (t.current + dt * 25 * speed) % path.centers.length;
    const i = Math.floor(t.current);
    const a = path.centers[i], b = path.centers[Math.min(i + 1, path.centers.length - 1)];
    const f = t.current - i;
    ref.current.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
  });
  if (!playing || !path) return null;
  return (
    <group ref={ref} userData={{ role: 'anim' }}>
      <SphereMesh c={[0, 0, 0]} R={R} role="anim" opacity={0.22} />
    </group>
  );
}

// --------------------------------------------------------------- rezové roviny
export function SectionPlanes3D() {
  const project = useStore((s) => s.project);
  const show = useStore((s) => s.show.sectionPlanes);
  const active = useStore((s) => s.activeSectionId);
  const { min, max } = useMemo(() => projectBounds(project), [project]);
  if (!show) return null;
  const c = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
  const size = Math.max(4, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 1.15);
  return (
    <group userData={{ role: 'section' }}>
      {project.sections.map((s) => {
        const pl = sectionPlane(s);
        const n = new THREE.Vector3(...pl.n);
        const o = new THREE.Vector3(...pl.o);
        // stred = priemet stredu modelu do roviny
        const center = c.clone().sub(n.clone().multiplyScalar(c.clone().sub(o).dot(n)));
        const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(...pl.u), new THREE.Vector3(...pl.v), n);
        const q = new THREE.Quaternion().setFromRotationMatrix(basis);
        const isActive = s.id === active;
        const labelPos = center.clone().addScaledVector(new THREE.Vector3(...pl.u), -size / 2).addScaledVector(new THREE.Vector3(...pl.v), size / 2);
        return (
          <group key={s.id}>
            <mesh position={center} quaternion={q} raycast={() => {}}>
              <planeGeometry args={[size, size]} />
              <meshBasicMaterial color={isActive ? '#e74c3c' : '#c0392b'} transparent opacity={isActive ? 0.16 : 0.07} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            <lineSegments position={center} quaternion={q} raycast={() => {}}>
              <edgesGeometry args={[new THREE.PlaneGeometry(size, size)]} />
              <lineBasicMaterial color="#c0392b" />
            </lineSegments>
            <Html zIndexRange={[20, 0]} position={labelPos} className="label3d label-sec" center>
              {s.label}-{s.label}
            </Html>
          </group>
        );
      })}
    </group>
  );
}

export function ClipController() {
  const gl = useThree((s) => s.gl);
  const project = useStore((s) => s.project);
  const clip = useStore((s) => s.show.clip);
  const active = useStore((s) => s.activeSectionId);
  useEffect(() => {
    const s = project.sections.find((x) => x.id === active);
    if (clip && s) {
      const pl = sectionPlane(s);
      const n = new THREE.Vector3(...pl.n);
      // ponecháme časť za rovinou (v smere pohľadu −n)
      gl.clippingPlanes = [new THREE.Plane(n.clone().negate(), n.dot(new THREE.Vector3(...pl.o)))];
    } else gl.clippingPlanes = [];
  }, [gl, project.sections, clip, active]);
  return null;
}

// --------------------------------------------------------------- mriežka a osi
export function GridAxes() {
  const show = useStore((s) => s.show.grid);
  const project = useStore((s) => s.project);
  const g = project.calc.groundLevel;
  const { min, max } = useMemo(() => projectBounds(project), [project]);
  const ext = Math.max(40, Math.ceil(Math.max(Math.abs(min[0]), Math.abs(max[0]), Math.abs(min[1]), Math.abs(max[1])) * 2.4 / 10) * 10);
  if (!show) return null;
  const L = Math.max(5, ext * 0.15);
  return (
    <group userData={{ role: 'helper' }}>
      <gridHelper args={[ext, ext, '#9aa3ad', '#d5dae0']} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, g]} raycast={() => {}} />
      <AxisLine to={[L, 0, 0]} color="#d62828" label="X" g={g} />
      <AxisLine to={[0, L, 0]} color="#2a9d3c" label="Y" g={g} />
      <AxisLine to={[0, 0, L]} color="#1f6fd1" label="Z" g={g} />
    </group>
  );
}

function AxisLine({ to, color, label, g }: { to: Vec3; color: string; label: string; g: number }) {
  const line = useMemo(() => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, g), new THREE.Vector3(to[0], to[1], to[2] + g)]);
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color }));
    l.raycast = () => {};
    return l;
  }, [to[0], to[1], to[2], g, color]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <primitive object={line} />
      <Html zIndexRange={[20, 0]} position={[to[0] * 1.05, to[1] * 1.05, to[2] * 1.05 + g]} center className="axis-label" style={{ color }}>
        {label}
      </Html>
    </group>
  );
}

// --------------------------------------------------------------- ovládanie kamery
export function ViewController() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as any;
  const size = useThree((s) => s.size);
  const req = useStore((s) => s.viewRequest);
  const focus = useStore((s) => s.focusRequest);
  const project = useStore((s) => s.project);

  const place = (dir: THREE.Vector3, center: THREE.Vector3, radius: number) => {
    const r = Math.max(radius, 1);
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const cam = camera as THREE.OrthographicCamera;
      cam.position.copy(center).addScaledVector(dir, r * 4 + 50);
      cam.zoom = Math.min(size.width, size.height) / (2.3 * r);
      cam.near = -5000;
      cam.far = 5000;
      cam.updateProjectionMatrix();
    } else {
      const cam = camera as THREE.PerspectiveCamera;
      const d = (r / Math.sin((cam.fov * Math.PI) / 360)) * 1.08;
      cam.position.copy(center).addScaledVector(dir, d);
      cam.near = Math.max(0.01, d / 2000);
      cam.far = d * 50 + 1000;
      cam.updateProjectionMatrix();
    }
    if (controls) {
      controls.target.copy(center);
      controls.update();
    } else camera.lookAt(center);
  };

  useEffect(() => {
    if (!req) return;
    const { min, max } = projectBounds(project);
    let center = new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    let radius = 0.5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    const dirs: Record<string, [number, number, number]> = {
      iso: [1, -1.3, 0.95],
      top: [0, -0.0001, 1],
      bottom: [0, -0.0001, -1],
      front: [0, -1, 0.0001],
      back: [0, 1, 0.0001],
      left: [-1, 0, 0.0001],
      right: [1, 0, 0.0001],
    };
    let dir: THREE.Vector3;
    if (req.dir === 'fit' || req.dir === 'selection') {
      dir = camera.position.clone().sub(controls?.target ?? center).normalize();
      if (req.dir === 'selection') {
        const st = useStore.getState();
        const sel = st.selection;
        if (sel.length) {
          const b = new THREE.Box3();
          for (const id of sel) {
            const o = viewportApi.scene?.getObjectByName(id);
            if (o) b.expandByObject(o);
          }
          if (!b.isEmpty()) {
            center = b.getCenter(new THREE.Vector3());
            radius = b.getSize(new THREE.Vector3()).length() / 2 + 0.5;
          }
        }
      }
    } else dir = new THREE.Vector3(...dirs[req.dir]).normalize();
    place(dir, center, radius);
  }, [req]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!focus) return;
    const dir = camera.position.clone().sub(controls?.target ?? new THREE.Vector3()).normalize();
    place(dir, new THREE.Vector3(...focus.center), focus.radius);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function ApiBridge() {
  const { gl, scene, camera, controls, size } = useThree();
  useEffect(() => {
    viewportApi.gl = gl;
    viewportApi.scene = scene;
    viewportApi.camera = camera;
    viewportApi.controls = controls;
    viewportApi.size = size;
  }, [gl, scene, camera, controls, size]);
  return null;
}

// --------------------------------------------------------------- návrh stožiarov (na posúdenie)
const propGeo = new THREE.CylinderGeometry(1, 1, 1, 12);

export function ProposalMasts() {
  const proposal = useStore((s) => s.proposal);
  if (!proposal) return null;
  return (
    <group userData={{ role: 'helper' }}>
      {proposal.masts.map((m, i) => (
        <group key={i} position={m.base}>
          <mesh position={[0, 0, m.height / 2]} rotation={[Math.PI / 2, 0, 0]} scale={[0.25, m.height, 0.25]} geometry={propGeo} userData={{ role: 'helper' }} raycast={() => {}}>
            <meshBasicMaterial color="#8e5be8" transparent opacity={0.55} depthWrite={false} />
          </mesh>
          <Html zIndexRange={[20, 0]} position={[0, 0, m.height + 0.8]} center className="label3d proposal-label">
            NS{i + 1} – návrh
          </Html>
        </group>
      ))}
    </group>
  );
}
