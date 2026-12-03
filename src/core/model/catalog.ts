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

export type LibraryCategory = 'budovy' | 'strechy' | 'technologie' | 'st-stavebne' | 'st-vn' | 'st-ochrana' | 'vlastne';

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
  /** Pomocný text vo vlastnostiach. */
  hint?: string;
  /** Rozmer Y sa nepoužíva (napr. vodiče – fázy sú dané parametrami). */
  hideLength?: boolean;
  /** Predvolene vyhodnocovať ako chránenú časť (predvolene áno). */
  protect?: boolean;
  /** Predvolene náhodná/zachytávacia sústava (kovový zachytávač). */
  natural?: boolean;
  /** Ďalšie kategórie knižnice, v ktorých sa druh zobrazuje. */
  alsoIn?: LibraryCategory[];
}

export function kindsInCategory(cat: LibraryCategory): KindDef[] {
  return KINDS.filter((k) => k.category === cat || k.alsoIn?.includes(cat));
}

const seg: ParamDef = { key: 'segments', label: 'Počet segmentov', unit: 'count', min: 8, max: 64, default: 24 };
const phases = (d = 3): ParamDef => ({ key: 'phases', label: 'Počet fáz (pólov)', unit: 'count', min: 1, max: 3, default: d });
const spacing = (d: number): ParamDef => ({ key: 'phaseSpacing', label: 'Rozstup fáz (v smere X)', unit: 'm', min: 0.1, default: d });
const support = (d: number): ParamDef => ({ key: 'supportHeight', label: 'Výška oceľovej podpery', unit: 'm', min: 0, default: d });
const insD = (d: number): ParamDef => ({ key: 'insulatorDiameter', label: 'Priemer izolátora', unit: 'm', min: 0.02, default: d });
const depth = (d: number): ParamDef => ({ key: 'depth', label: 'Hĺbka pod terénom', unit: 'm', min: 0, default: d });
const APP_HINT = 'Šírka = priemer hlavy/prístroja, výška = horná hrana nad pätou. Fázy sú v smere lokálnej osi X. Rozmery sú orientačné – upravte podľa dodávateľa.';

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
  { kind: 'steelStructure', label: 'Kovová konštrukcia', category: 'technologie', layerId: 'technologie', defaults: { width: 4, length: 3, height: 2.5 }, params: [{ key: 'profile', label: 'Rozmer profilu', unit: 'm', min: 0.02, default: 0.15 }], material: 'oceľ', color: '#6f7b86', onRoof: true, alsoIn: ['st-stavebne'] },
  { kind: 'equipment', label: 'Technologické zariadenie', category: 'technologie', layerId: 'technologie', defaults: { width: 2, length: 1.5, height: 1.5 }, params: [], material: 'oceľ', color: '#c9b98f', onRoof: true },

  // ================= Elektrická stanica – stavebné objekty
  { kind: 'foundation', label: 'Základ technologického zariadenia', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 3, length: 2, height: 0.3 }, params: [], material: 'betón', color: '#a9adb1', protect: false, hint: 'Výška = časť nad terénom.' },
  { kind: 'plinth', label: 'Betónový podstavec', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 1, length: 1, height: 0.5 }, params: [], material: 'betón', color: '#b3b7bb', protect: false },
  { kind: 'concreteStructure', label: 'Betónová konštrukcia', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 4, length: 0.3, height: 2.5 }, params: [], material: 'betón', color: '#bfc3c7' },
  { kind: 'portal', label: 'Portálová konštrukcia', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 10, length: 0.6, height: 12 }, params: [
    { key: 'profile', label: 'Šírka stĺpa', unit: 'm', min: 0.05, default: 0.5 },
    { key: 'beamHeight', label: 'Výška priečnika', unit: 'm', min: 0.05, default: 0.8 },
    { key: 'peakHeight', label: 'Výška špíc nad priečnikom', unit: 'm', min: 0, default: 0 },
  ], material: 'oceľ', color: '#7a8590', hint: 'Šírka = rozpätie portálu (os X), výška = horná hrana priečnika. Špice pre zachytávacie laná sú súčasťou portálu – ak má portál pôsobiť ako zachytávač, zapnite „Náhodná zachytávacia sústava“, alebo pridajte tyče/laná.' },
  { kind: 'supportStructure', label: 'Podperná konštrukcia', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 0.8, length: 0.8, height: 2.5 }, params: [{ key: 'profile', label: 'Rozmer stĺpa', unit: 'm', min: 0.05, default: 0.3 }], material: 'oceľ', color: '#7a8590', hint: 'Šírka × dĺžka = horná doska.' },
  { kind: 'fence', label: 'Oplotenie stanice', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 20, length: 0.05, height: 2.2 }, params: [
    { key: 'postSpacing', label: 'Rozstup stĺpikov', unit: 'm', min: 0.5, default: 2.5 },
    { key: 'postSize', label: 'Rozmer stĺpika', unit: 'm', min: 0.02, default: 0.06 },
  ], material: 'oceľ', color: '#8e979f', protect: false, hint: 'Šírka = dĺžka úseku oplotenia (os X).' },
  { kind: 'serviceBuilding', label: 'Prevádzková budova', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 12, length: 8, height: 4 }, params: [], material: 'murivo', color: '#c7ccd1' },
  { kind: 'substationBuilding', label: 'Trafostaničná budova', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 6, length: 3, height: 3 }, params: [], material: 'betón', color: '#c2c7cc' },
  { kind: 'cableTrench', label: 'Káblový kanál', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 10, length: 1, height: 0.1 }, params: [depth(0.8)], material: 'betón', color: '#9da2a7', protect: false, hint: 'Šírka = dĺžka kanála (os X), výška = časť nad terénom.' },
  { kind: 'cableShaft', label: 'Káblová šachta', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 1.5, length: 1.5, height: 0.1 }, params: [depth(1.5)], material: 'betón', color: '#9da2a7', protect: false, hint: 'Výška = časť nad terénom.' },
  { kind: 'cableBridge', label: 'Káblový most', category: 'st-stavebne', layerId: 'st-stavebne', defaults: { width: 8, length: 0.6, height: 4 }, params: [
    { key: 'trayHeight', label: 'Výška žľabu', unit: 'm', min: 0.02, default: 0.15 },
    { key: 'columnSize', label: 'Rozmer stĺpa', unit: 'm', min: 0.05, default: 0.25 },
  ], material: 'oceľ', color: '#8a939c', hint: 'Šírka = rozpätie (os X), výška = horná hrana žľabu.' },

  // ================= Elektrická stanica – VN/VVN zariadenia
  { kind: 'powerTransformer', label: 'Výkonový transformátor', category: 'st-vn', layerId: 'st-vn', defaults: { width: 6, length: 3.5, height: 8 }, params: [
    { key: 'tankHeight', label: 'Výška nádoby', unit: 'm', min: 0.5, default: 4 },
    { key: 'radiatorDepth', label: 'Hĺbka chladičov', unit: 'm', min: 0, default: 1 },
    { key: 'conservator', label: 'Konzervátor (1 = áno)', unit: 'count', min: 0, max: 1, default: 1 },
  ], material: 'oceľ', color: '#6d8a6a', hint: 'Šírka × dĺžka = nádoba, výška = hrot VN priechodiek.' },
  { kind: 'currentTransformer', label: 'Prístrojový transformátor prúdu', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.6, length: 0.6, height: 6.5 }, params: [phases(), spacing(2), support(2.5), insD(0.35), { key: 'headHeight', label: 'Výška hlavy', unit: 'm', min: 0, default: 0.9 }], material: 'porcelán/oceľ', color: '#b9a78a', hint: APP_HINT, hideLength: true },
  { kind: 'voltageTransformer', label: 'Prístrojový transformátor napätia', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.6, length: 0.6, height: 6.2 }, params: [phases(), spacing(2), support(2.5), insD(0.35), { key: 'baseHeight', label: 'Výška nádoby pri päte', unit: 'm', min: 0, default: 0.8 }, { key: 'headHeight', label: 'Výška hlavy', unit: 'm', min: 0, default: 0.4 }], material: 'porcelán/oceľ', color: '#b9a78a', hint: APP_HINT, hideLength: true },
  { kind: 'circuitBreaker', label: 'Výkonový vypínač', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.4, length: 0.4, height: 6.5 }, params: [phases(), spacing(2), support(2.5), { key: 'headLength', label: 'Dĺžka zhášadla (os Y)', unit: 'm', min: 0, default: 1.4 }], material: 'porcelán/oceľ', color: '#a7b6c4', hint: APP_HINT, hideLength: true },
  { kind: 'loadSwitch', label: 'Odpínač', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.25, length: 0.25, height: 4.5 }, params: [phases(), spacing(2), support(2.5), { key: 'poleDistance', label: 'Vzdialenosť izolátorov (os Y)', unit: 'm', min: 0.2, default: 1.6 }], material: 'porcelán/oceľ', color: '#a7b6c4', hint: APP_HINT, hideLength: true },
  { kind: 'disconnector', label: 'Odpojovač', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.25, length: 0.25, height: 4.5 }, params: [phases(), spacing(2), support(2.5), { key: 'poleDistance', label: 'Vzdialenosť izolátorov (os Y)', unit: 'm', min: 0.2, default: 2 }], material: 'porcelán/oceľ', color: '#a7b6c4', hint: APP_HINT, hideLength: true },
  { kind: 'earthingSwitch', label: 'Uzemňovač', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.1, length: 0.1, height: 4.5 }, params: [phases(), spacing(2), support(2.5)], material: 'oceľ', color: '#8f9aa5', hint: APP_HINT, hideLength: true },
  { kind: 'fuseSwitch', label: 'Poistkový odpínač', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.15, length: 0.15, height: 3 }, params: [phases(), spacing(0.6), support(2), { key: 'poleDistance', label: 'Vzdialenosť izolátorov (os Y)', unit: 'm', min: 0.1, default: 0.6 }], material: 'porcelán/oceľ', color: '#a7b6c4', hint: APP_HINT, hideLength: true },
  { kind: 'surgeArrester', label: 'Prepäťová ochrana (zvodič)', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.3, length: 0.3, height: 5 }, params: [phases(), spacing(2), support(2.5), insD(0.3)], material: 'polymér', color: '#9c8a7a', hint: APP_HINT, hideLength: true },
  { kind: 'postInsulator', label: 'Podperný izolátor', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.25, length: 0.25, height: 4.5 }, params: [phases(), spacing(2), support(2.5), insD(0.25)], material: 'porcelán', color: '#c9b79a', hint: APP_HINT, hideLength: true },
  { kind: 'bushing', label: 'Priechodka', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.25, length: 0.25, height: 2.5 }, params: [], material: 'porcelán', color: '#c9b79a', round: true, hint: 'Šírka = priemer, výška = dĺžka. Vodorovnú priechodku natočte okolo osi X/Y.' },
  { kind: 'cableSealingEnd', label: 'VN/VVN káblová koncovka', category: 'st-vn', layerId: 'st-vn', defaults: { width: 0.4, length: 0.4, height: 5 }, params: [phases(), spacing(2), support(2.5), insD(0.3), { key: 'headHeight', label: 'Výška hlavy', unit: 'm', min: 0, default: 0.3 }], material: 'porcelán/polymér', color: '#b9a78a', hint: APP_HINT, hideLength: true },
  { kind: 'hvConductor', label: 'Vodič (holý / izolovaný)', category: 'st-vn', layerId: 'st-vn', defaults: { width: 10, length: 0.03, height: 8 }, params: [phases(), { ...spacing(2), label: 'Rozstup fáz (v smere Y)' }, { key: 'diameter', label: 'Priemer vodiča', unit: 'm', min: 0.005, default: 0.03 }], material: 'AlFe', color: '#9aa1a8', hint: 'Šírka = dĺžka vodiča (os X), výška = výška osi vodiča nad pätou. Fázy v smere Y.', hideLength: true },
  { kind: 'busbar', label: 'Prípojnice (rúrkové)', category: 'st-vn', layerId: 'st-vn', defaults: { width: 20, length: 0.1, height: 8 }, params: [phases(), { ...spacing(2), label: 'Rozstup fáz (v smere Y)' }, { key: 'diameter', label: 'Priemer rúrky', unit: 'm', min: 0.01, default: 0.1 }], material: 'AlMgSi', color: '#c0c6cc', hint: 'Šírka = dĺžka prípojníc (os X), výška = výška osi nad pätou. Fázy v smere Y.', hideLength: true },
  { kind: 'cableRoute', label: 'Káblové vedenie (trasa)', category: 'st-vn', layerId: 'st-vn', defaults: { width: 10, length: 0.4, height: 0.1 }, params: [depth(1)], material: 'kábel', color: '#5b5f63', protect: false, hint: 'Trasa uložená v zemi – nevyhodnocuje sa. Šírka = dĺžka trasy (os X).' },

  // ================= Elektrická stanica – zachytávacie zariadenia
  { kind: 'lightningMast', label: 'Zachytávací stožiar (na konštrukcii)', category: 'st-ochrana', layerId: 'zachytavanie', defaults: { width: 0.25, length: 0.25, height: 6 }, params: [], material: 'FeZn', color: '#d9c66a', round: true, natural: true, protect: false, hint: 'Šírka = priemer päty, výška = hrot. Uplatňuje sa ako zachytávač.' },
  { kind: 'freestandingMast', label: 'Samostatne stojaci bleskozvodný stožiar', category: 'st-ochrana', layerId: 'zachytavanie', defaults: { width: 0.6, length: 0.6, height: 25 }, params: [], material: 'FeZn', color: '#d9c66a', round: true, natural: true, protect: false, hint: 'Šírka = priemer päty, výška = hrot nad pätou. Uplatňuje sa ako zachytávač.' },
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

export const CONDUCTOR_ROLES: { role: ConductorRole; label: string; layerId: string; interceptor: boolean; diameter: number; material: string; earth?: boolean }[] = [
  { role: 'airTermination', label: 'Zachytávacie vedenie', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'AlMgSi Ø8' },
  { role: 'ridgeConductor', label: 'Zachytávací hrebeň', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'AlMgSi Ø8' },
  { role: 'meshConductor', label: 'Mrežová sústava', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'AlMgSi Ø8' },
  { role: 'roofConductor', label: 'Vodič na streche', layerId: 'zachytavanie', interceptor: true, diameter: 0.008, material: 'FeZn Ø8' },
  { role: 'shieldWire', label: 'Zachytávacie lano', layerId: 'zachytavanie', interceptor: true, diameter: 0.011, material: 'lano FeZn' },
  { role: 'downConductor', label: 'Zvádzacie vedenie (zvod)', layerId: 'zvody', interceptor: false, diameter: 0.008, material: 'FeZn Ø8' },
  { role: 'earthing', label: 'Uzemňovacia sústava (pás)', layerId: 'uzemnenie', interceptor: false, diameter: 0.01, material: 'FeZn 30×4', earth: true },
  { role: 'earthRod', label: 'Zemniaca tyč', layerId: 'uzemnenie', interceptor: false, diameter: 0.02, material: 'FeZn Ø20', earth: true },
  { role: 'bonding', label: 'Prepojovací vodič', layerId: 'uzemnenie', interceptor: false, diameter: 0.01, material: 'FeZn 30×4', earth: true },
];

export type RoleDef = { role: ConductorRole; label: string; layerId: string; interceptor: boolean; diameter: number; material: string; earth?: boolean };

export const ROLE_MAP = Object.fromEntries(CONDUCTOR_ROLES.map((r) => [r.role, r])) as Record<ConductorRole, RoleDef>;

/** Uzemňovacie prvky (v zemi) – do výpočtu valivej gule nevstupujú. */
export function isEarthRole(role: ConductorRole): boolean {
  return !!ROLE_MAP[role]?.earth;
}

/** Druhy objektov podľa pracovného režimu (poradie kategórií v knižnici). */
export const MODE_CATEGORIES: Record<'buildings' | 'substation', { id: LibraryCategory; label: string }[]> = {
  buildings: [
    { id: 'budovy', label: 'Budovy' },
    { id: 'strechy', label: 'Strechy' },
    { id: 'technologie', label: 'Technologické zariadenia' },
  ],
  substation: [
    { id: 'st-stavebne', label: 'Stavebné objekty stanice' },
    { id: 'st-vn', label: 'VN a VVN zariadenia' },
    { id: 'st-ochrana', label: 'Zachytávacie stožiare' },
  ],
};

export const MATERIALS = ['AlMgSi', 'FeZn', 'Cu', 'nerez (V4A)', 'oceľ', 'hliník', 'AlFe', 'betón', 'murivo', 'krytina', 'hydroizolácia', 'sklo', 'porcelán', 'polymér', 'iný'];
