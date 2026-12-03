import type { Vec3 } from '../geometry/vec';
import type { CalcSettings, LpsClass } from '../model/types';

/** Stav kontrolného bodu. */
export const STATUS_PROTECTED = 0;
export const STATUS_REVIEW = 1;
export const STATUS_UNPROTECTED = 2;
export type PointStatus = 0 | 1 | 2;

export const STATUS_LABEL: Record<PointStatus, string> = {
  0: 'chránené',
  1: 'na preverenie',
  2: 'nechránené',
};

/** Druh kontrolného bodu: 0 = plocha, 1 = hrana, 2 = roh. */
export type PointKind = 0 | 1 | 2;

export type PlaceLocation = 'plocha strechy' | 'šikmá plocha' | 'stena' | 'spodná plocha' | 'hrana' | 'roh';

/** Zistené nechránené (alebo na preverenie) miesto – zhluk susedných bodov. */
export interface UnprotectedPlace {
  id: string;
  status: PointStatus;
  objectId: string;
  objectName: string;
  location: PlaceLocation;
  count: number;
  /** Plocha zasiahnutých stien [m²] (hrany a rohy sa do plochy nezapočítavajú). */
  area: number;
  /** Dĺžka zasiahnutých hrán [m]. */
  edgeLength: number;
  centroid: Vec3;
  min: Vec3;
  max: Vec3;
  /** Najmenší prienik gule do okolitých prvkov (0 = voľný dotyk) [m]. */
  worstDepth: number;
  /** Stred valivej gule pri najhoršom dotyku. */
  sphereCenter: Vec3;
  /** Bod dotyku. */
  touchPoint: Vec3;
}

export interface ObjectSummary {
  objectId: string;
  objectName: string;
  points: number;
  protectedPts: number;
  review: number;
  unprotected: number;
  area: number;
  areaUnprotected: number;
}

/** Kontrolné body uložené v plochých poliach (kompaktné pre ukladanie). */
export interface ResultPoints {
  /** x,y,z */
  p: number[];
  /** normála */
  n: number[];
  kind: number[];
  /** index do objectIds */
  obj: number[];
  area: number[];
  status: number[];
  /** R − max. vôľa (≤ tolerancia → dotyk) [m] */
  depth: number[];
  /** stred gule pre najlepšiu nájdenú polohu */
  c: number[];
  /** Indexy bodov chránených mrežovou metódou (plochy pokryté mrežou). */
  mesh?: number[];
}

export interface RsmStats {
  nPoints: number;
  nProtected: number;
  nReview: number;
  nUnprotected: number;
  areaTotal: number;
  areaUnprotected: number;
  areaReview: number;
  durationMs: number;
  distanceQueries: number;
  /** Bodov chránených mrežovou metódou. */
  nMesh?: number;
}

export interface RsmResult {
  id: string;
  createdAt: string;
  appVersion: string;
  method: 'rolling-sphere';
  /** Odtlačok vstupných údajov – na zistenie neaktuálnosti výsledku. */
  inputHash: string;
  standardId: string;
  standardEdition: string;
  lpsClass: LpsClass;
  radius: number;
  settings: CalcSettings;
  stats: RsmStats;
  objectIds: string[];
  objectNames: string[];
  points: ResultPoints;
  places: UnprotectedPlace[];
  perObject: ObjectSummary[];
  assumptions: string[];
}

export interface RsmProgress {
  phase: 'príprava' | 'vzorkovanie' | 'výpočet' | 'vyhodnotenie';
  done: number;
  total: number;
}
