import type { Vec2 } from '../geometry/vec';

/**
 * Nezávislý opis technického výkresu (v metroch modelu, os v smeruje hore).
 * Rovnaký opis sa vykresľuje do SVG (obrazovka) aj do PDF – zaručuje zhodu náhľadu a výstupu.
 */
export type PenId =
  | 'cut'
  | 'outline'
  | 'beyond'
  | 'ground'
  | 'lps'
  | 'lpsBeyond'
  | 'down'
  | 'earth'
  | 'sphere'
  | 'envelope'
  | 'dim'
  | 'section'
  | 'thin';

export interface Pen {
  /** Hrúbka čiary na papieri [mm]. */
  width: number;
  color: string;
  /** Čiarkovanie na papieri [mm]. */
  dash?: number[];
}

export const PENS: Record<PenId, Pen> = {
  cut: { width: 0.5, color: '#111111' },
  outline: { width: 0.25, color: '#333333' },
  beyond: { width: 0.13, color: '#8a8a8a' },
  ground: { width: 0.5, color: '#3a2a1a' },
  lps: { width: 0.5, color: '#c99a00' },
  lpsBeyond: { width: 0.25, color: '#d4a800', dash: [1.5, 0.8] },
  down: { width: 0.35, color: '#b07800', dash: [3, 1] },
  earth: { width: 0.35, color: '#7a5a2a', dash: [4, 1, 1, 1] },
  sphere: { width: 0.25, color: '#1f6fd1', dash: [2, 1] },
  envelope: { width: 0.4, color: '#1f6fd1' },
  dim: { width: 0.18, color: '#222222' },
  section: { width: 0.35, color: '#c0392b', dash: [6, 1.5, 1, 1.5] },
  thin: { width: 0.13, color: '#555555' },
};

export const COLORS = {
  protected: '#2e9e44',
  unprotected: '#e02424',
  review: '#f28c00',
  sphere: '#1f6fd1',
  lps: '#e6c200',
  cutFill: '#d9d9d9',
};

export type DItem =
  | { t: 'line'; a: Vec2; b: Vec2; pen: PenId }
  | { t: 'poly'; pts: Vec2[]; closed: boolean; pen: PenId; fill?: string }
  | { t: 'circle'; c: Vec2; r: number; pen: PenId; fill?: string }
  | { t: 'mark'; c: Vec2; size: number; color: string; shape: 'dot' | 'cross' | 'rod' | 'square' | 'down' }
  | {
      t: 'text';
      p: Vec2;
      text: string;
      size: number;
      anchor: 'start' | 'middle' | 'end';
      color?: string;
      bold?: boolean;
      dx?: number;
      dy?: number;
    }
  | { t: 'dim'; a: Vec2; b: Vec2; offset: number; text: string }
  | { t: 'level'; p: Vec2; text: string; side: 'left' | 'right' }
  | { t: 'sectionMark'; a: Vec2; b: Vec2; label: string; view: Vec2 };

export interface Drawing {
  title: string;
  subtitle?: string;
  items: DItem[];
  /** Obal kreslenej oblasti [m]. */
  min: Vec2;
  max: Vec2;
  /** Doporučená mierka (menovateľ), 0 = automaticky. */
  scale?: number;
}

export const STANDARD_SCALES = [10, 20, 25, 50, 75, 100, 150, 200, 250, 500, 1000, 2000];

/** Najmenší štandardný menovateľ mierky, pri ktorom sa výkres zmestí do plochy w×h [mm]. */
export function fitScale(d: Drawing, widthMm: number, heightMm: number, marginMm = 18): number {
  const w = Math.max(1e-6, d.max[0] - d.min[0]);
  const h = Math.max(1e-6, d.max[1] - d.min[1]);
  for (const s of STANDARD_SCALES) {
    if ((w * 1000) / s <= widthMm - 2 * marginMm && (h * 1000) / s <= heightMm - 2 * marginMm) return s;
  }
  return STANDARD_SCALES[STANDARD_SCALES.length - 1];
}

export function fmtLevel(z: number): string {
  const s = Math.abs(z) < 0.0005 ? '±0,000' : (z > 0 ? '+' : '−') + Math.abs(z).toFixed(3).replace('.', ',');
  return s;
}

export function fmtLen(m: number, digits = 2): string {
  return m.toFixed(digits).replace('.', ',');
}
