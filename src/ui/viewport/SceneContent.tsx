import { useMemo, useEffect, useState, memo } from 'react';
import * as THREE from 'three';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { TransformControls, Html, Line } from '@react-three/drei';
import { useStore, layerVisible, layerLocked, findItem } from '../../state/store';
import type { SceneObject, LpsElement, Vec3, LpsConductor } from '../../core/model/types';
import { objectLocalParts, objectWorldParts } from '../../core/geometry/objects';
import { partsGeometry, partsEdges, segmentMatrix } from './geom';
import { newRod, newConductor, newSupport } from '../../core/model/factory';
import { KIND_MAP, isEarthRole } from '../../core/model/catalog';
import { toggleMeshFaceAt } from '../../state/actions';
import { deg2rad, rad2deg } from '../../core/geometry/vec';

const LPS_COLOR: Record<string, string> = {
  rod: '#e6c200',
  airTermination: '#e6c200',
  ridgeConductor: '#e6c200',
  meshConductor: '#e6c200',
  roofConductor: '#e0b400',
  shieldWire: '#e6c200',
  downConductor: '#d08c00',
  earthing: '#7a5a2a',
  earthRod: '#7a5a2a',
  bonding: '#9a6a3a',
  support: '#8a8f96',
};
const SEL_COLOR = '#ff7a00';

const shapeKey = (o: SceneObject) => JSON.stringify([o.kind, o.width, o.length, o.height, o.params, o.parts ?? null, o.baseSize ?? null]);

// --------------------------------------------------------------- prichytenie bodu
const worldCache = new Map<string, { key: string; verts: Vec3[] }>();
function objectVerts(o: SceneObject): Vec3[] {
  const key = shapeKey(o) + JSON.stringify([o.position, o.rotation]);
  const c = worldCache.get(o.id);
  if (c && c.key === key) return c.verts;
  const verts = objectWorldParts(o).flatMap((p) => p.verts);
  worldCache.set(o.id, { key, verts });
  return verts;
}

export function snapPoint(pt: THREE.Vector3, hitId?: string): Vec3 {
  const st = useStore.getState();
  const p: Vec3 = [pt.x, pt.y, pt.z];
  const R = 0.3;
  if (st.snapVertices) {
    let best: Vec3 | null = null;
    let bd = R;
    const cand: Vec3[] = [];
    const obj = hitId ? st.project.objects.find((o) => o.id === hitId) : undefined;
    if (obj) cand.push(...objectVerts(obj));
    for (const e of st.project.lps) {
      if (e.type === 'conductor') cand.push(...e.points);
      else if (e.type === 'rod') cand.push(e.base);
    }
    for (const v of cand) {
      const d = Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    if (best) return [best[0], best[1], best[2]];
  }
  if (st.snap > 0) {
    p[0] = Math.round(p[0] / st.snap) * st.snap;
    p[1] = Math.round(p[1] / st.snap) * st.snap;
  }
  return p.map((x) => Math.round(x * 1000) / 1000) as Vec3;
}

const ELEVATED = new Set(['airTermination', 'ridgeConductor', 'meshConductor', 'roofConductor', 'shieldWire']);

export function finishConductor() {
  const st = useStore.getState();
  if (st.draft.length < 2) {
    if (st.draft.length) st.notify('Vedenie potrebuje aspoň dva body.', 'error');
    useStore.setState({ draft: [] });
    return;
  }
  const c = newConductor(st.conductorRole, st.draft);
  st.commit((p) => p.lps.push(c));
  useStore.setState({ draft: [] });
  st.notify(`Vytvorené: ${c.name} (${st.draft.length} bodov).`, 'ok');
}

function onSurfaceClick(e: ThreeEvent<MouseEvent>, hitId?: string) {
  if (e.delta > 4) return;
  const st = useStore.getState();
  e.stopPropagation();
  if (st.tool === 'select') {
    if (!hitId) {
      if (!(e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey)) st.select([]);
      useStore.setState({ vertexSel: null });
      return;
    }
    const { obj, el } = findItem(st.project, hitId);
    const layer = obj?.layerId ?? el?.layerId;
    if (layer && layerLocked(st.project, layer)) {
      st.notify('Vrstva je zamknutá.', 'info');
      return;
    }
    useStore.setState({ vertexSel: null });
    st.select([hitId], e.nativeEvent.shiftKey || e.nativeEvent.ctrlKey || e.nativeEvent.metaKey, e.nativeEvent.altKey);
    return;
  }
  if (st.tool === 'mesh') {
    const obj = hitId ? st.project.objects.find((o) => o.id === hitId) : undefined;
    if (!obj || !e.face) {
      st.notify('Kliknite na strechu alebo stenu objektu.', 'info');
      return;
    }
    if (layerLocked(st.project, obj.layerId)) {
      st.notify('Vrstva je zamknutá.', 'info');
      return;
    }
    const n = e.face.normal;
    toggleMeshFaceAt(obj.id, [e.point.x, e.point.y, e.point.z], [n.x, n.y, n.z]);
    return;
  }
  const p = snapPoint(e.point, hitId);
  if (st.tool === 'rod') {
    const n = st.project.lps.filter((x) => x.type === 'rod').length + 1;
    const rod = newRod(p, st.rodHeight, `T${n}`);
    st.commit((pr) => pr.lps.push(rod));
  } else if (st.tool === 'support') {
    const s = newSupport(p, 0.1);
    st.commit((pr) => pr.lps.push(s));
  } else if (st.tool === 'conductor') {
    const off = ELEVATED.has(st.conductorRole) ? st.drawOffset : 0;
    const q: Vec3 = [p[0], p[1], Math.round((p[2] + off) * 1000) / 1000];
    const last = st.draft[st.draft.length - 1];
    if (last && Math.hypot(last[0] - q[0], last[1] - q[1], last[2] - q[2]) < 1e-3) return;
    useStore.setState({ draft: [...st.draft, q] });
  }
}

function onSurfaceDouble(e: ThreeEvent<MouseEvent>) {
  const st = useStore.getState();
  if (st.tool === 'conductor') {
    e.stopPropagation();
    finishConductor();
  }
}

function onSurfaceMove(e: ThreeEvent<PointerEvent>) {
  const st = useStore.getState();
  const hitId = (e.object.userData?.id as string) ?? undefined;
  const p = st.tool !== 'select' ? snapPoint(e.point, hitId) : ([e.point.x, e.point.y, e.point.z] as Vec3);
  useStore.setState({ cursor: p });
}

// --------------------------------------------------------------- objekty
const ObjectView = memo(function ObjectView({ obj, selected, ghost }: { obj: SceneObject; selected: boolean; ghost: boolean }) {
  const key = shapeKey(obj);
  const parts = useMemo(() => objectLocalParts(obj), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const geo = useMemo(() => partsGeometry(parts), [parts]);
  const edges = useMemo(() => partsEdges(parts), [parts]);
  useEffect(() => () => {
    geo.dispose();
    edges.dispose();
  }, [geo, edges]);
  const color = obj.naturalAirTermination ? '#d9c66a' : obj.color ?? KIND_MAP[obj.kind]?.color ?? '#b9c2cc';
  return (
    <group
      name={obj.id}
      userData={{ role: 'structure', id: obj.id }}
      position={obj.position}
      rotation={[deg2rad(obj.rotation[0]), deg2rad(obj.rotation[1]), deg2rad(obj.rotation[2])]}
    >
      <mesh
        geometry={geo}
        userData={{ role: 'structure-mat', id: obj.id }}
        onClick={(e) => onSurfaceClick(e, obj.id)}
        onDoubleClick={onSurfaceDouble}
        onPointerMove={onSurfaceMove}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={color}
          emissive={selected ? SEL_COLOR : '#000000'}
          emissiveIntensity={selected ? 0.35 : 0}
          roughness={0.85}
          metalness={0.05}
          transparent={ghost}
          opacity={ghost ? 0.35 : 1}
          polygonOffset
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>
      <lineSegments geometry={edges} userData={{ role: 'structure-edges' }}>
        <lineBasicMaterial color={selected ? SEL_COLOR : '#3b4148'} />
      </lineSegments>
    </group>
  );
});

// --------------------------------------------------------------- bleskozvod
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 10);
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitSphere = new THREE.SphereGeometry(1, 12, 8);

function lpsMaterialColor(el: LpsElement, selected: boolean) {
  if (selected) return SEL_COLOR;
  if (el.type === 'conductor') return LPS_COLOR[el.role];
  return LPS_COLOR[el.type];
}

const RodView = memo(function RodView({ el, selected, labels }: { el: Extract<LpsElement, { type: 'rod' }>; selected: boolean; labels: boolean }) {
  const r = Math.max(el.diameter / 2, 0.025);
  const color = lpsMaterialColor(el, selected);
  return (
    <group name={el.id} position={el.base} userData={{ role: 'lps', id: el.id }}>
      <mesh
        position={[0, 0, el.height / 2]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[r, el.height, r]}
        geometry={unitCyl}
        userData={{ id: el.id }}
        onClick={(e) => onSurfaceClick(e, el.id)}
        onPointerMove={onSurfaceMove}
      >
        <meshStandardMaterial color={color} metalness={0.6} roughness={0.35} emissive={color} emissiveIntensity={0.25} />
      </mesh>
      <mesh position={[0, 0, el.height]} scale={r * 2.2} geometry={unitSphere} userData={{ id: el.id }} onClick={(e) => onSurfaceClick(e, el.id)}>
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.3} />
      </mesh>
      {labels && (
        <Html zIndexRange={[20, 0]} position={[0, 0, el.height + 0.35]} center className="label3d">
          {el.name}
        </Html>
      )}
    </group>
  );
});

const ConductorView = memo(function ConductorView({ el, selected, vsel }: { el: LpsConductor; selected: boolean; vsel: number | null }) {
  const r = Math.max(el.diameter / 2, 0.02);
  const color = lpsMaterialColor(el, selected);
  const mats = useMemo(() => {
    const out: THREE.Matrix4[] = [];
    for (let i = 0; i + 1 < el.points.length; i++) out.push(segmentMatrix(el.points[i], el.points[i + 1], r));
    return out;
  }, [el.points, r]);
  return (
    <group name={el.id} userData={{ role: 'lps', id: el.id }}>
      {mats.map((m, i) => (
        <mesh
          key={i}
          matrixAutoUpdate={false}
          matrix={m}
          geometry={unitCyl}
          userData={{ id: el.id }}
          onClick={(e) => onSurfaceClick(e, el.id)}
          onDoubleClick={onSurfaceDouble}
          onPointerMove={onSurfaceMove}
        >
          <meshStandardMaterial color={color} metalness={0.5} roughness={0.4} emissive={color} emissiveIntensity={isEarthRole(el.role) ? 0.05 : 0.25} />
        </mesh>
      ))}
      {selected &&
        el.points.map((p, i) => (
          <mesh
            key={`h${i}`}
            name={`vh-${el.id}-${i}`}
            position={p}
            scale={Math.max(0.09, r * 3)}
            geometry={unitSphere}
            userData={{ role: 'helper' }}
            onClick={(e) => {
              if (e.delta > 4) return;
              e.stopPropagation();
              useStore.setState({ vertexSel: { id: el.id, index: i } });
            }}
          >
            <meshBasicMaterial color={vsel === i ? '#ff2d2d' : '#ffffff'} depthTest={false} transparent opacity={0.95} />
          </mesh>
        ))}
    </group>
  );
});

const SupportView = memo(function SupportView({ el, selected }: { el: Extract<LpsElement, { type: 'support' }>; selected: boolean }) {
  const h = Math.max(0.01, el.height);
  return (
    <group name={el.id} position={el.position} userData={{ role: 'lps', id: el.id }}>
      <mesh position={[0, 0, h / 2]} scale={[0.16, 0.16, h]} geometry={unitBox} userData={{ id: el.id }} onClick={(e) => onSurfaceClick(e, el.id)} onPointerMove={onSurfaceMove}>
        <meshStandardMaterial color={selected ? SEL_COLOR : LPS_COLOR.support} />
      </mesh>
    </group>
  );
});

// --------------------------------------------------------------- rozpracované vedenie
function DraftLine() {
  const draft = useStore((s) => s.draft);
  const cursor = useStore((s) => s.cursor);
  const tool = useStore((s) => s.tool);
  const role = useStore((s) => s.conductorRole);
  const off = useStore((s) => s.drawOffset);
  if (tool !== 'conductor' || draft.length === 0) return null;
  const pts = draft.map((p) => new THREE.Vector3(...p));
  if (cursor) pts.push(new THREE.Vector3(cursor[0], cursor[1], cursor[2] + (ELEVATED.has(role) ? off : 0)));
  return (
    <group userData={{ role: 'helper' }}>
      {pts.length >= 2 && <Line points={pts} color="#ff7a00" lineWidth={3} />}
      {draft.map((p, i) => (
        <mesh key={i} position={p} scale={0.08} geometry={unitSphere} userData={{ role: 'helper' }}>
          <meshBasicMaterial color="#ff7a00" depthTest={false} />
        </mesh>
      ))}
    </group>
  );
}

// --------------------------------------------------------------- manipulátor
function Gizmo() {
  const selection = useStore((s) => s.selection);
  const vsel = useStore((s) => s.vertexSel);
  const mode = useStore((s) => s.transformMode);
  const snap = useStore((s) => s.snap);
  const project = useStore((s) => s.project);
  const tool = useStore((s) => s.tool);
  const scene = useThree((s) => s.scene);
  const [target, setTarget] = useState<THREE.Object3D | null>(null);
  const single = selection.length === 1 ? selection[0] : null;
  const item = single ? findItem(project, single) : null;
  const locked = item ? layerLocked(project, (item.obj ?? item.el)!.layerId) : false;
  useEffect(() => {
    let name: string | null = null;
    if (tool === 'select' && single && !locked) name = vsel && vsel.id === single ? `vh-${vsel.id}-${vsel.index}` : single;
    setTarget(name ? scene.getObjectByName(name) ?? null : null);
  }, [single, vsel, project, scene, tool, locked]);
  if (!target || !item) return null;
  const isObj = !!item.obj;
  const isVertex = !!vsel && vsel.id === single;
  const effMode = isObj && !isVertex ? mode : 'translate';
  const apply = () => {
    const st = useStore.getState();
    const o = target;
    const r3 = (x: number) => Math.round(x * 1000) / 1000;
    if (isVertex && vsel) {
      const np: Vec3 = [r3(o.position.x), r3(o.position.y), r3(o.position.z)];
      st.commit((p) => {
        const c = p.lps.find((x) => x.id === vsel.id) as LpsConductor | undefined;
        if (c) c.points[vsel.index] = np;
      });
      return;
    }
    if (isObj) {
      const sx = o.scale.x, sy = o.scale.y, sz = o.scale.z;
      st.commit((p) => {
        const x = p.objects.find((q) => q.id === single);
        if (!x) return;
        x.position = [r3(o.position.x), r3(o.position.y), r3(o.position.z)];
        x.rotation = [o.rotation.x, o.rotation.y, o.rotation.z].map((a) => Math.round(rad2deg(a) * 100) / 100) as Vec3;
        if (Math.abs(sx - 1) > 1e-6 || Math.abs(sy - 1) > 1e-6 || Math.abs(sz - 1) > 1e-6) {
          x.width = r3(Math.max(0.01, x.width * Math.abs(sx)));
          x.length = r3(Math.max(0.01, x.length * Math.abs(sy)));
          x.height = r3(Math.max(0.01, x.height * Math.abs(sz)));
          if (KIND_MAP[x.kind]?.round) x.length = x.width;
        }
      });
      o.scale.set(1, 1, 1);
      return;
    }
    const el = item.el!;
    const d: Vec3 = [o.position.x, o.position.y, o.position.z];
    st.commit((p) => {
      const x = p.lps.find((q) => q.id === el.id);
      if (!x) return;
      if (x.type === 'rod') x.base = d.map(r3) as Vec3;
      else if (x.type === 'support') x.position = d.map(r3) as Vec3;
      else x.points = x.points.map((q) => [r3(q[0] + d[0]), r3(q[1] + d[1]), r3(q[2] + d[2])] as Vec3);
    });
    if (el.type === 'conductor') o.position.set(0, 0, 0);
  };
  return (
    <TransformControls
      object={target}
      mode={effMode}
      size={0.8}
      translationSnap={snap > 0 ? snap : null}
      rotationSnap={deg2rad(5)}
      onMouseUp={apply}
    />
  );
}

// --------------------------------------------------------------- terén na kreslenie
function GroundPlane() {
  const g = useStore((s) => s.project.calc.groundLevel);
  return (
    <mesh position={[0, 0, g - 0.001]} onClick={(e) => onSurfaceClick(e)} onDoubleClick={onSurfaceDouble} onPointerMove={onSurfaceMove} userData={{ role: 'helper' }}>
      <planeGeometry args={[2000, 2000]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

export function SceneContent() {
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const labels = useStore((s) => s.show.labels);
  const vsel = useStore((s) => s.vertexSel);
  const sel = new Set(selection);
  return (
    <>
      <GroundPlane />
      {project.objects
        .filter((o) => layerVisible(project, o.layerId))
        .map((o) => (
          <ObjectView key={o.id} obj={o} selected={sel.has(o.id)} ghost={false} />
        ))}
      {project.lps
        .filter((e) => layerVisible(project, e.layerId))
        .map((e) =>
          e.type === 'rod' ? (
            <RodView key={e.id} el={e} selected={sel.has(e.id)} labels={labels} />
          ) : e.type === 'support' ? (
            <SupportView key={e.id} el={e} selected={sel.has(e.id)} />
          ) : (
            <ConductorView key={e.id} el={e} selected={sel.has(e.id)} vsel={vsel && vsel.id === e.id ? vsel.index : null} />
          ),
        )}
      <DraftLine />
      <Gizmo />
    </>
  );
}
