import type { ObjectKind, ConductorRole } from './types';

export type ParamUnit = 'm' | 'deg' | 'count';

export interface ParamDef {
  key: string;
  label: string;
  unit: ParamUnit;
  min?: number;
  max?: number;
  default: number;
}

export type LibraryCategory = 'budovy' | 'strechy' | 'technologie' | 'vlastne';

export interface KindDef {
  kind: ObjectKind;
  label: string;
  category: LibraryCategory;
  layerId: string;
  defaults: { width: number; length: number; height: number };
  params: ParamDef[];
  material: string;
  color: string;
  /** Objekt sa typicky umiestňuje na strechu (pri vložení na označený objekt). */
  onRoof?: boolean;
  /** Rozmery width = length (napr. valec – priemer). */
  round?: boolean;
  /** Skryť nastavenie dĺžky (riadená šírkou). */
  hint?: string;
}

const seg: ParamDef = { key: 'segments', label: 'Počet segmentov', unit: 'count', min: 8, max: 64, default: 24 };

export const KINDS: KindDef[] = [
  // ---------------- Budovy / stavebné
  { kind: 'building', label: 'Obdĺžniková budova', category: 'budovy', layerId: 'budovy', defaults: { width: 20, length: 15, height: 8 }, params: [], material: 'murivo', color: '#b9c2cc' },
  { kind: 'box', label: 'Kváder', category: 'budovy', layerId: 'budovy', defaults: { width: 4, length: 3, height: 2 }, params: [], material: 'betón', color: '#c4c9cf' },
  { kind: 'cylinder', label: 'Valec', category: 'budovy', layerId: 'budovy', defaults: { width: 3, length: 3, height: 5 }, params: [seg], material: 'betón', color: '#c4c9cf', round: true, hint: 'Šírka = priemer' },
  { kind: 'chimney', label: 'Komín', category: 'budovy', layerId: 'budovy', defaults: { width: 0.8, length: 0.8, height: 1.5 }, params: [], material: 'murivo', color: '#a8756a', onRoof: true },
  { kind: 'rooftopStructure', label: 'Nadstavba na streche', category: 'budovy', layerId: 'budovy', defaults: { width: 6, length: 4, height: 3 }, params: [], material: 'murivo', color: '#b9c2cc', onRoof: true },
  { kind: 'dormer', label: 'Strešný vikier', category: 'budovy', layerId: 'strechy', defaults: { width: 2, length: 2.5, height: 2 }, params: [{ key: 'roofHeight', label: 'Výška strieška', unit: 'm', min: 0, default: 0.8 }], material: 'murivo', color: '#b9c2cc', onRoof: true },
  // ---------------- Strechy
  { kind: 'flatRoof', label: 'Plochá strecha', category: 'strechy', layerId: 'strechy', defaults: { width: 20, length: 15, height: 0.3 }, params: [], material: 'hydroizolácia', color: '#8c949c', onRoof: true },
  { kind: 'gableRoof', label: 'Sedlová strecha', category: 'strechy', layerId: 'strechy', defaults: { width: 20, length: 15, height: 4 }, params: [], material: 'krytina', color: '#9c5a46', onRoof: true, hint: 'Hrebeň v smere lokálnej osi Y' },
  { kind: 'shedRoof', label: 'Šikmá (pultová) strecha', category: 'strechy', layerId: 'strechy', defaults: { width: 20, length: 15, height: 3 }, params: [{ key: 'lowHeight', label: 'Výška nižšej strany', unit: 'm', min: 0, default: 0.5 }], material: 'krytina', color: '#9c5a46', onRoof: true, hint: 'Vyššia strana v smere +X' },
  { kind: 'hipRoof', label: 'Valbová strecha', category: 'strechy', layerId: 'strechy', defaults: { width: 15, length: 20, height: 4 }, params: [{ key: 'ridgeLength', label: 'Dĺžka hrebeňa', unit: 'm', min: 0, default: 5 }], material: 'krytina', color: '#9c5a46', onRoof: true },
  { kind: 'parapet', label: 'Atika', category: 'strechy', layerId: 'strechy', defaults: { width: 20, length: 15, height: 0.6 }, params: [{ key: 'thickness', label: 'Hrúbka atiky', unit: 'm', min: 0.05, default: 0.3 }], material: 'murivo', color: '#aab2bb', onRoof: true },
  // ---------------- Technológie
  { kind: 'acUnit', label: 'Klimatizačná jednotka', category: 'technologie', layerId: 'technologie', defaults: { width: 1.2, length: 0.8, height: 1.0 }, params: [], material: 'oceľ', color: '#d9dde1', onRoof: true },
  { kind: 'hvacUnit', label: 'Vzduchotechnická jednotka', category: 'technologie', layerId: 'technologie', defaults: { width: 3.5, length: 1.6, height: 1.8 }, params: [], material: 'oceľ', color: '#cfd6dc', onRoof: true },
  { kind: 'ventPipe', label: 'Vetrací vývod', category: 'technologie', layerId: 'technologie', defaults: { width: 0.2, length: 0.2, height: 0.8 }, params: [{ ...seg, default: 16 }], material: 'oceľ', color: '#9aa4ad', onRoof: true, round: true, hint: 'Šírka = priemer' },
  { kind: 'antenna', label: 'Anténa', category: 'technologie', layerId: 'technologie', defaults: { width: 1.0, length: 1.0, height: 2.5 }, params: [{ key: 'mastDiameter', label: 'Priemer stožiarika', unit: 'm', min: 0.01, default: 0.05 }], material: 'oceľ', color: '#8d969e', onRoof: true, hint: 'Šírka = dĺžka ramena' },
  { kind: 'mast', label: 'Stožiar', category: 'technologie', layerId: 'technologie', defaults: { width: 0.15, length: 0.15, height: 6 }, params: [{ ...seg, default: 12 }], material: 'oceľ', color: '#7d868f', round: true, hint: 'Šírka = priemer' },
  { kind: 'solarThermal', label: 'Solárne panely (kolektory)', category: 'technologie', layerId: 'technologie', defaults: { width: 4, length: 2, height: 1.4 }, params: [
    { key: 'rows', label: 'Počet radov', unit: 'count', min: 1, default: 1 },
    { key: 'tilt', label: 'Sklon panelov', unit: 'deg', min: 1, max: 80, default: 35 },
    { key: 'clearance', label: 'Výška spodnej hrany', unit: 'm', min: 0, default: 0.3 },
  ], material: 'hliník/sklo', color: '#2f4f6e', onRoof: true },
  { kind: 'pvArray', label: 'Fotovoltické panely', category: 'technologie', layerId: 'technologie', defaults: { width: 10, length: 6, height: 0.9 }, params: [
    { key: 'rows', label: 'Počet radov', unit: 'count', min: 1, default: 3 },
    { key: 'tilt', label: 'Sklon panelov', unit: 'deg', min: 1, max: 80, default: 15 },
    { key: 'clearance', label: 'Výška spodnej hrany', unit: 'm', min: 0, default: 0.3 },
  ], material: 'hliník/sklo', color: '#1f3a5c', onRoof: true, hint: 'Dĺžka = celková hĺbka poľa, výška = horná hrana' },
  { kind: 'skylight', label: 'Svetlík', category: 'technologie', layerId: 'technologie', defaults: { width: 1.5, length: 1.5, height: 0.8 }, params: [{ key: 'curbHeight', label: 'Výška obruby', unit: 'm', min: 0, default: 0.3 }], material: 'polykarbonát', color: '#b7d7e8', onRoof: true },
  { kind: 'steelStructure', label: 'Kovová konštrukcia', category: 'technologie', layerId: 'technologie', defaults: { width: 4, length: 3, height: 2.5 }, params: [{ key: 'profile', label: 'Rozmer profilu', unit: 'm', min: 0.02, default: 0.15 }], material: 'oceľ', color: '#6f7b86', onRoof: true },
  { kind: 'equipment', label: 'Technologické zariadenie', category: 'technologie', layerId: 'technologie', defaults: { width: 2, length: 1.5, height: 1.5 }, params: [], material: 'oceľ', color: '#c9b98f', onRoof: true },
];

export const KIND_MAP: Record<string, KindDef> = Object.fromEntries(KINDS.map((k) => [k.kind, k]));

export function kindLabel(kind: ObjectKind): string {
  if (kind === 'custom') return 'Vlastný objekt';
  return KIND_MAP[kind]?.label ?? kind;
}

export function defaultParams(kind: ObjectKind): Record<string, number> {
  const d = KIND_MAP[kind];
  const p: Record<string, number> = {};
  if (d) for (const pd of d.params) p[pd.key] = pd.default;
  return p;
}

export const CONDUCTOR_ROLES: { role: ConductorRole; label: string; layerId: string; interceptor: boolean; diameter: number; material: string }[] = [
  { role: 'airTermination', label: 'Zachytávacie vedenie', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'AlMgSi Ø8' },
  { role: 'ridgeConductor', label: 'Zachytávací hrebeň', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'AlMgSi Ø8' },
  { role: 'meshConductor', label: 'Mrežová sústava', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'AlMgSi Ø8' },
  { role: 'roofConductor', label: 'Vodič na streche', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'FeZn Ø8' },
  { role: 'downConductor', label: 'Zvádzacie vedenie (zvod)', layerId: 'zvody', interceptor: false, diameter: 0.008, material: 'FeZn Ø8' },
  { role: 'earthing', label: 'Uzemňovacia sústava', layerId: 'uzemnenie', interceptor: false, diameter: 0.01, material: 'FeZn 30×4' },
];

export const ROLE_MAP = Object.fromEntries(CONDUCTOR_ROLES.map((r) => [r.role, r])) as Record<ConductorRole, (typeof CONDUCTOR_ROLES)[number]>;

export const MATERIALS = ['AlMgSi', 'FeZn', 'Cu', 'nerez (V4A)', 'oceľ', 'hliník', 'betón', 'murivo', 'krytina', 'hydroizolácia', 'sklo', 'iný'];
