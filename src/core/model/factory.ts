import type {
  Project,
  Layer,
  SceneObject,
  ObjectKind,
  LpsRod,
  LpsConductor,
  LpsSupport,
  ConductorRole,
  SectionDef,
  SectionKind,
  CalcSettings,
  Vec3,
  AppMode,
  SubstationInfo,
} from './types';
import { PROJECT_SCHEMA, PROJECT_VERSION } from './types';
import { KIND_MAP, defaultParams, ROLE_MAP, kindLabel } from './catalog';
import { cloneStandard, DEFAULT_STANDARD, type StandardParams } from '../standards/db';
import { cloneNorms, DEFAULT_NORMS, type NormRecord } from '../standards/norms';

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}${counter.toString(36)}`;
}

export function defaultLayers(): Layer[] {
  return [
    { id: 'budovy', name: 'Budovy', visible: true, locked: false, color: '#b9c2cc' },
    { id: 'strechy', name: 'Strechy', visible: true, locked: false, color: '#9c5a46' },
    { id: 'technologie', name: 'Technológie', visible: true, locked: false, color: '#cfd6dc' },
    { id: 'zachytavanie', name: 'Zachytávacia sústava', visible: true, locked: false, color: '#e6c200' },
    { id: 'zvody', name: 'Zvody', visible: true, locked: false, color: '#d08c00' },
    { id: 'uzemnenie', name: 'Uzemnenie', visible: true, locked: false, color: '#7a5a2a' },
    { id: 'vlastne', name: 'Vlastné objekty', visible: true, locked: false, color: '#a0a8b0' },
    { id: 'st-stavebne', name: 'Stanica – stavebné objekty', visible: true, locked: false, color: '#a9adb1' },
    { id: 'st-vn', name: 'Stanica – VN/VVN zariadenia', visible: true, locked: false, color: '#a7b6c4' },
    { id: 'navrh', name: 'Návrh na posúdenie', visible: true, locked: false, color: '#8e5be8' },
  ];
}

export function defaultSubstation(): SubstationInfo {
  return {
    nominalVoltageKv: null,
    highestVoltageKv: null,
    stationType: '',
    installation: '',
    equipmentType: '',
    lightningImpulseKv: null,
    switchingImpulseKv: null,
  };
}

export function defaultPdfInclude(): Project['pdf']['include'] {
  return { report: true, view3d: true, viewLps: true, viewSphere: true, viewResult: true, roofPlan: true, sections: true, places: true, equipment: true, norms: true, defects: true };
}

export function defaultCalc(): CalcSettings {
  return {
    lpsClass: 'III',
    radiusOverride: null,
    sampleSpacing: 0.5,
    tolerance: 0.01,
    reviewBand: 0.1,
    directionSamples: 160,
    evaluateWalls: true,
    groundLevel: 0,
  };
}

export function createProject(name = 'Nový projekt', standard?: StandardParams, mode: AppMode = 'buildings', norms?: NormRecord[]): Project {
  const now = new Date().toISOString();
  return {
    schema: PROJECT_SCHEMA,
    version: PROJECT_VERSION,
    id: uid('prj'),
    name,
    mode,
    substation: defaultSubstation(),
    meshes: [],
    norms: cloneNorms(norms ?? DEFAULT_NORMS),
    info: {
      number: '',
      address: '',
      investor: '',
      designer: '',
      company: '',
      description: '',
      date: now.slice(0, 10),
      drawingPrefix: 'BL',
      buildingType: '',
    },
    units: 'm',
    layers: defaultLayers(),
    objects: [],
    lps: [],
    sections: [],
    calc: defaultCalc(),
    standard: cloneStandard(standard ?? DEFAULT_STANDARD),
    customLibrary: [],
    pdf: {
      paper: 'A3',
      include: defaultPdfInclude(),
      roofPlanScale: 0,
    },
    result: null,
    createdAt: now,
    modifiedAt: now,
  };
}

export function newObject(kind: ObjectKind, position: Vec3 = [0, 0, 0], overrides: Partial<SceneObject> = {}): SceneObject {
  const def = KIND_MAP[kind];
  return {
    id: uid('obj'),
    kind,
    name: kindLabel(kind),
    layerId: def?.layerId ?? 'vlastne',
    position,
    rotation: [0, 0, 0],
    width: def?.defaults.width ?? 1,
    length: def?.defaults.length ?? 1,
    height: def?.defaults.height ?? 1,
    params: defaultParams(kind),
    material: def?.material ?? '',
    protect: def?.protect ?? true,
    naturalAirTermination: def?.natural ?? false,
    color: def?.color,
    ...overrides,
  };
}

export function newRod(base: Vec3, height = 2, name = 'Tyč'): LpsRod {
  return { id: uid('rod'), type: 'rod', name, layerId: 'zachytavanie', base, height, diameter: 0.016, material: 'AlMgSi Ø16', interceptor: true };
}

export function newConductor(role: ConductorRole, points: Vec3[], name?: string): LpsConductor {
  const r = ROLE_MAP[role];
  return {
    id: uid('cond'),
    type: 'conductor',
    role,
    name: name ?? r.label,
    layerId: r.layerId,
    points,
    diameter: r.diameter,
    material: r.material,
    interceptor: r.interceptor,
  };
}

export function newSupport(position: Vec3, height = 0.1): LpsSupport {
  return { id: uid('sup'), type: 'support', name: 'Podpera vedenia', layerId: 'zachytavanie', position, height, material: 'betón/PVC' };
}

const LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function nextSectionLabel(existing: SectionDef[]): string {
  const used = new Set(existing.map((s) => s.label));
  for (const c of LABELS) if (!used.has(c)) return c;
  for (const a of LABELS) for (const b of LABELS) if (!used.has(a + b)) return a + b;
  return `S${existing.length + 1}`;
}

export function newSection(kind: SectionKind, origin: Vec3, existing: SectionDef[]): SectionDef {
  const az = kind === 'x' ? 0 : kind === 'y' ? -90 : 0;
  const tilt = kind === 'z' ? 90 : 0;
  return {
    id: uid('sec'),
    label: nextSectionLabel(existing),
    kind,
    origin,
    azimuth: kind === 'custom' ? 30 : az,
    tilt: kind === 'custom' ? 0 : tilt,
    viewDepth: 30,
    showBeyond: true,
    showSphere: true,
    includeInPdf: true,
    pdfScale: 0,
  };
}
