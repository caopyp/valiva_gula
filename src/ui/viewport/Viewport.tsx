import './geom';
import { useLayoutEffect, useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, GizmoHelper, GizmoViewport } from '@react-three/drei';
import { useStore } from '../../state/store';
import { SceneContent } from './SceneContent';
import { ResultPoints, FocusSphere, AnimationSphere, SectionPlanes3D, ClipController, GridAxes, ViewController, ApiBridge, ProposalMasts } from './Overlays3D';
import { ROLE_MAP } from '../../core/model/catalog';

function CameraRig() {
  const ortho = useStore((s) => s.ortho);
  const set = useThree((s) => s.set);
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as any;
  const lastTarget = useRef(new THREE.Vector3(0, 0, 3));
  const cams = useMemo(() => {
    const p = new THREE.PerspectiveCamera(40, 1, 0.05, 5000);
    p.up.set(0, 0, 1);
    p.position.set(45, -55, 38);
    const o = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
    o.up.set(0, 0, 1);
    o.position.copy(p.position);
    o.zoom = 12;
    return { p, o };
  }, []);

  useLayoutEffect(() => {
    const from = ortho ? cams.p : cams.o;
    const to = ortho ? cams.o : cams.p;
    const target = lastTarget.current;
    const fovH = Math.tan((cams.p.fov * Math.PI) / 360);
    if (ortho) {
      const dist = from.position.distanceTo(target);
      cams.o.zoom = size.height / Math.max(1e-3, 2 * dist * fovH);
      cams.o.position.copy(from.position);
    } else {
      const visH = size.height / Math.max(1e-6, cams.o.zoom);
      const dist = visH / (2 * fovH);
      const dir = from.position.clone().sub(target).normalize();
      cams.p.position.copy(target).addScaledVector(dir, dist);
    }
    to.quaternion.copy(from.quaternion);
    to.updateProjectionMatrix();
    set({ camera: to });
  }, [ortho]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    cams.p.aspect = size.width / Math.max(1, size.height);
    cams.p.updateProjectionMatrix();
    cams.o.left = -size.width / 2;
    cams.o.right = size.width / 2;
    cams.o.top = size.height / 2;
    cams.o.bottom = -size.height / 2;
    cams.o.updateProjectionMatrix();
  }, [size, cams]);

  useEffect(() => {
    if (controls?.target) {
      controls.target.copy(lastTarget.current);
      controls.update();
    }
  }, [controls]);

  useFrame(() => {
    if (controls?.target) lastTarget.current.copy(controls.target);
  });
  return null;
}

function ViewButtons() {
  const requestView = useStore((s) => s.requestView);
  const ortho = useStore((s) => s.ortho);
  const set = useStore((s) => s.set);
  const b = (dir: Parameters<typeof requestView>[0], label: string, title: string) => (
    <button className="vbtn" title={title} onClick={() => requestView(dir)}>
      {label}
    </button>
  );
  return (
    <div className="view-buttons">
      {b('iso', 'ISO', 'Izometrický pohľad')}
      {b('top', 'Hore', 'Pohľad zhora (pôdorys)')}
      {b('bottom', 'Dole', 'Pohľad zdola')}
      {b('front', 'Spredu', 'Pohľad spredu (od −Y)')}
      {b('back', 'Zozadu', 'Pohľad zozadu (od +Y)')}
      {b('left', 'Zľava', 'Pohľad zľava (od −X)')}
      {b('right', 'Sprava', 'Pohľad sprava (od +X)')}
      {b('fit', '⤢', 'Zobraziť celý model')}
      <button className={`vbtn ${ortho ? 'on' : ''}`} title="Prepnúť perspektívny / kolmý (ortogonálny) pohľad" onClick={() => set({ ortho: !ortho })}>
        {ortho ? 'Kolmý' : 'Persp.'}
      </button>
    </div>
  );
}

function ToolHint() {
  const tool = useStore((s) => s.tool);
  const role = useStore((s) => s.conductorRole);
  const draft = useStore((s) => s.draft.length);
  if (tool === 'select') return null;
  const txt =
    tool === 'rod'
      ? 'Kliknutím na povrch umiestnite zachytávaciu tyč. Esc – koniec.'
      : tool === 'support'
        ? 'Kliknutím umiestnite podperu vedenia. Esc – koniec.'
        : tool === 'mesh'
          ? 'Mrežová sústava: kliknite na strechu alebo stenu objektu – pokryje sa mrežou s okom podľa triedy LPS. Opakovaný klik plochu odoberie. Esc – koniec.'
          : `${ROLE_MAP[role].label}: klikajte body trasy (${draft}). Dvojklik / Enter – dokončiť, Backspace – späť o bod, Esc – zrušiť.`;
  return <div className="tool-hint">{txt}</div>;
}

function CalcOverlay() {
  const calc = useStore((s) => s.calc);
  if (!calc.running) return null;
  const p = calc.progress;
  const pct = p && p.total > 0 ? Math.round((100 * p.done) / p.total) : 0;
  return (
    <div className="calc-overlay">
      <div>Výpočet valivej gule – {p?.phase ?? ''}</div>
      <div className="progress">
        <div style={{ width: `${pct}%` }} />
      </div>
      <div className="muted">
        {p?.done ?? 0} / {p?.total ?? 0} kontrolných bodov
      </div>
    </div>
  );
}

export function Viewport() {
  const tool = useStore((s) => s.tool);
  return (
    <div className={`viewport ${tool !== 'select' ? 'drawing' : ''}`}>
      <Canvas
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        dpr={[1, 2]}
        onPointerMissed={(e) => {
          if (e.type === 'click' && useStore.getState().tool === 'select' && !(e.shiftKey || e.ctrlKey)) useStore.getState().select([]);
        }}
        onCreated={({ gl }) => {
          gl.localClippingEnabled = true;
          gl.setClearColor('#eef1f4');
        }}
      >
        <CameraRig />
        <OrbitControls makeDefault enableDamping={false} zoomToCursor />
        <hemisphereLight args={['#ffffff', '#8c8f94', 1.1]} />
        <directionalLight position={[40, -30, 60]} intensity={1.6} />
        <directionalLight position={[-30, 40, 20]} intensity={0.5} />
        <GridAxes />
        <SceneContent />
        <ResultPoints />
        <FocusSphere />
        <AnimationSphere />
        <ProposalMasts />
        <SectionPlanes3D />
        <ClipController />
        <ViewController />
        <ApiBridge />
        <GizmoHelper alignment="bottom-right" margin={[70, 70]}>
          <GizmoViewport disabled axisColors={['#d62828', '#2a9d3c', '#1f6fd1']} labelColor="#ffffff" />
        </GizmoHelper>
      </Canvas>
      <ViewButtons />
      <ToolHint />
      <CalcOverlay />
    </div>
  );
}
