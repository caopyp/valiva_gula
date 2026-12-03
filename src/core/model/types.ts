import type { Vec3 } from '../geometry/vec';
import type { StandardParams, LpsClass } from '../standards/db';

export type { Vec3 } from '../geometry/vec';
export type { LpsClass } from '../standards/db';

/** Druhy parametrických stavebných a technologických objektov. */
export type ObjectKind =
  // stavebné
  | 'building'
  | 'box'
  | 'cylinder'
  | 'chimney'
  | 'shedRoof'
  | 'gableRoof'
  | 'hipRoof'
  | 'flatRoof'
  | 'parapet'
  | 'dormer'
  | 'rooftopStructure'
  // technologické
  | 'acUnit'
  | 'hvacUnit'
  | 'ventPipe'
  | 'antenna'
  | 'mast'
  | 'solarThermal'
  | 'pvArray'
  | 'skylight'
  | 'steelStructure'
  | 'equipment'
  // elektrická stanica – stavebné objekty
  | 'foundation'
  | 'plinth'
  | 'concreteStructure'
  | 'portal'
  | 'supportStructure'
  | 'fence'
  | 'serviceBuilding'
  | 'substationBuilding'
  | 'cableTrench'
  | 'cableShaft'
  | 'cableBridge'
  // elektrická stanica – VN/VVN zariadenia
  | 'powerTransformer'
  | 'currentTransformer'
  | 'voltageTransformer'
  | 'circuitBreaker'
  | 'loadSwitch'
  | 'disconnector'
  | 'earthingSwitch'
  | 'fuseSwitch'
  | 'surgeArrester'
  | 'postInsulator'
  | 'bushing'
  | 'cableSealingEnd'
  | 'hvConductor'
  | 'busbar'
  | 'cableRoute'
  // elektrická stanica – zachytávacie stožiare
  | 'lightningMast'
  | 'freestandingMast'
  // vlastný zložený objekt
  | 'custom';

/** Časť vlastného (zloženého) objektu – v lokálnych súradniciach objektu. */
export interface CustomPart {
  kind: Exclude<ObjectKind, 'custom'>;
  position: Vec3;
  rotation: Vec3;
  width: number;
  length: number;
  height: number;
  params: Record<string, number>;
}

export interface SceneObject {
  id: string;
  kind: ObjectKind;
  name: string;
  layerId: string;
  /** Poloha stredu podstavy [m]. */
  position: Vec3;
  /** Natočenie okolo osí X, Y, Z [°] (poradie XYZ). */
  rotation: Vec3;
  /** Rozmer v smere lokálnej osi X [m]. */
  width: number;
  /** Rozmer v smere lokálnej osi Y [m]. */
  length: number;
  /** Výška (lokálna os Z) [m]. */
  height: number;
  /** Doplnkové parametre podľa druhu objektu. */
  params: Record<string, number>;
  material: string;
  /** Objekt sa vyhodnocuje ako chránená časť stavby. */
  protect: boolean;
  /** Kovový objekt použitý ako náhodná (prirodzená) zachytávacia sústava. */
  naturalAirTermination: boolean;
  /** Pre druh 'custom'. */
  parts?: CustomPart[];
  /** Pre druh 'custom' – rozmery, pri ktorých boli časti definované. */
  baseSize?: Vec3;
  color?: string;
}

export type ConductorRole =
  | 'airTermination'
  | 'ridgeConductor'
  | 'meshConductor'
  | 'roofConductor'
  | 'shieldWire'
  | 'downConductor'
  | 'earthing'
  | 'earthRod'
  | 'bonding';

export interface LpsRod {
  id: string;
  type: 'rod';
  name: string;
  layerId: string;
  /** Päta tyče. */
  base: Vec3;
  /** Dĺžka tyče nad pätou [m]. */
  height: number;
  /** Priemer [m]. */
  diameter: number;
  material: string;
  /** Uplatňuje sa ako zachytávač vo výpočte valivej gule. */
  interceptor: boolean;
}

export interface LpsConductor {
  id: string;
  type: 'conductor';
  role: ConductorRole;
  name: string;
  layerId: string;
  points: Vec3[];
  diameter: number;
  material: string;
  interceptor: boolean;
  /** Príslušnosť k skupine (napr. vygenerovaná mrežová sústava – MeshDef.id). */
  group?: string;
}

export interface LpsSupport {
  id: string;
  type: 'support';
  name: string;
  layerId: string;
  position: Vec3;
  /** Výška podpery [m] (zvyčajne 0.05–0.2 m). */
  height: number;
  material: string;
}

export type LpsElement = LpsRod | LpsConductor | LpsSupport;

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  color: string;
}

export type SectionKind = 'x' | 'y' | 'z' | 'custom';

/**
 * Rezová rovina. Normála: n = (cos(tilt)·cos(azimuth), cos(tilt)·sin(azimuth), sin(tilt)).
 * tilt = 0° → zvislá rovina, tilt = 90° → vodorovná rovina.
 */
export interface SectionDef {
  id: string;
  /** Označenie, napr. 'A' → REZ A-A. */
  label: string;
  kind: SectionKind;
  /** Bod roviny. */
  origin: Vec3;
  azimuth: number;
  tilt: number;
  /** Hĺbka pohľadu za rezovou rovinou [m]. */
  viewDepth: number;
  showBeyond: boolean;
  showSphere: boolean;
  includeInPdf: boolean;
  /** Mierka do PDF (0 = automaticky). */
  pdfScale: number;
  /** Popis rezu (napr. „cez transformátor T1“). */
  name?: string;
}

export interface CalcSettings {
  lpsClass: LpsClass;
  /** Ručne zadaný polomer [m] (null = podľa normovej databázy). */
  radiusOverride: number | null;
  /** Rozostup kontrolných bodov na povrchoch [m]. */
  sampleSpacing: number;
  /** Výpočtová tolerancia [m] – prienik do tejto hodnoty sa považuje za dotyk. */
  tolerance: number;
  /** Pásmo na preverenie [m] – chránené body s rezervou menšou ako táto hodnota sú oranžové. */
  reviewBand: number;
  /** Počet smerov hrubého prehľadávania polohy stredu gule na jeden bod. */
  directionSamples: number;
  /** Vyhodnocovať aj zvislé steny (bočné údery). */
  evaluateWalls: boolean;
  /** Úroveň terénu [m]. */
  groundLevel: number;
}

export interface ProjectInfo {
  number: string;
  address: string;
  investor: string;
  designer: string;
  company: string;
  description: string;
  date: string;
  drawingPrefix: string;
  buildingType: string;
}

export interface PdfSettings {
  paper: 'A3' | 'A4';
  include: {
    report: boolean;
    view3d: boolean;
    viewLps: boolean;
    viewSphere: boolean;
    viewResult: boolean;
    roofPlan: boolean;
    sections: boolean;
    places: boolean;
    /** Zoznam zariadení / objektov a ich vyhodnotenie. */
    equipment: boolean;
    /** Použité normy a ich vydania. */
    norms: boolean;
    /** Zoznam zistených nedostatkov. */
    defects: boolean;
  };
  roofPlanScale: number;
}

export interface CustomObjectDef {
  id: string;
  name: string;
  category: string;
  baseSize: Vec3;
  parts: CustomPart[];
}

/** Pracovný režim aplikácie. */
export type AppMode = 'buildings' | 'substation';

/** Údaje o elektrickej stanici (režim 2). Hodnoty zadáva projektant – program ich nedopĺňa odhadom. */
export interface SubstationInfo {
  /** Menovité napätie sústavy Un [kV] (null = nezadané). */
  nominalVoltageKv: number | null;
  /** Najvyššie napätie zariadenia Um [kV] (null = nezadané). */
  highestVoltageKv: number | null;
  /** Druh stanice (transformovňa, rozvodňa, spínacia stanica …). */
  stationType: string;
  /** Vyhotovenie. */
  installation: 'outdoor' | 'indoor' | '';
  /** Druh zariadenia / poznámka k izolácii. */
  equipmentType: string;
  /** Menovité výdržné atmosférické impulzné napätie [kV] (null = nezadané). */
  lightningImpulseKv: number | null;
  /** Menovité výdržné spínacie impulzné napätie [kV] (null = nezadané). */
  switchingImpulseKv: number | null;
}

/** Definícia mrežovej sústavy vygenerovanej na plochách objektu. */
export interface MeshDef {
  id: string;
  name: string;
  objectId: string;
  /** Kľúče plôch objektu (pozri core/lps/mesh.ts). */
  faces: string[];
  /** Veľkosť oka [m]. */
  spacing: number;
  /** Trieda LPS, z ktorej je oko prevzaté (null = zadané ručne). */
  lpsClass: LpsClass | null;
  /** Odsadenie vodičov od povrchu [m]. */
  offset: number;
}

export const PROJECT_SCHEMA = 'valiva-gula/project';
export const PROJECT_VERSION = 1;

export interface Project {
  schema: typeof PROJECT_SCHEMA;
  version: number;
  id: string;
  name: string;
  /** Pracovný režim: budovy / elektrické stanice. */
  mode: AppMode;
  substation: SubstationInfo;
  meshes: MeshDef[];
  /** Snímka spoločnej databázy noriem použitej v projekte. */
  norms: import('../standards/norms').NormRecord[];
  info: ProjectInfo;
  units: 'm' | 'mm';
  layers: Layer[];
  objects: SceneObject[];
  lps: LpsElement[];
  sections: SectionDef[];
  calc: CalcSettings;
  /** Snímka normových parametrov použitých v projekte. */
  standard: StandardParams;
  customLibrary: CustomObjectDef[];
  pdf: PdfSettings;
  result: import('../rsm/types').RsmResult | null;
  createdAt: string;
  modifiedAt: string;
}
