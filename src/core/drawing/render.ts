import { type Drawing, type DItem, PENS, type Pen } from './types';
import type { Vec2 } from '../geometry/vec';

/** Kresliace rozhranie v súradniciach papiera [mm], os y nadol. */
export interface Backend {
  line(x1: number, y1: number, x2: number, y2: number, pen: Pen): void;
  poly(pts: [number, number][], closed: boolean, pen: Pen | null, fill?: string): void;
  circle(cx: number, cy: number, r: number, pen: Pen | null, fill?: string): void;
  text(x: number, y: number, s: string, size: number, anchor: 'start' | 'middle' | 'end', color: string, bold: boolean, angle: number): void;
  clipStart?(x: number, y: number, w: number, h: number): void;
  clipEnd?(): void;
}

export interface PaperMap {
  /** Menovateľ mierky (1:scale). */
  scale: number;
  /** Poloha ľavého horného rohu kresby na papieri [mm]. */
  ox: number;
  oy: number;
}

export function paperSize(d: Drawing, scale: number): [number, number] {
  return [((d.max[0] - d.min[0]) * 1000) / scale, ((d.max[1] - d.min[1]) * 1000) / scale];
}

/** Vykreslí výkres cez zvolené rozhranie (SVG alebo PDF). */
export function renderDrawing(d: Drawing, be: Backend, map: PaperMap) {
  const k = 1000 / map.scale;
  const P = (p: Vec2): [number, number] => [map.ox + (p[0] - d.min[0]) * k, map.oy + (d.max[1] - p[1]) * k];
  const [W, H] = paperSize(d, map.scale);
  // poradie: výplne, čiary, značky, texty, kóty; geometria sa oreže na plochu výkresu,
  // kóty a popisy nie
  const order = (i: DItem) => (i.t === 'poly' && i.fill ? 0 : i.t === 'line' || i.t === 'poly' || i.t === 'circle' ? 1 : i.t === 'mark' ? 2 : 3);
  const items = d.items.slice().sort((a, b) => order(a) - order(b));
  let clipped = false;
  if (be.clipStart) {
    be.clipStart(map.ox, map.oy, W, H);
    clipped = true;
  }
  for (const it of items) {
    if (clipped && order(it) === 3) {
      be.clipEnd?.();
      clipped = false;
    }
    switch (it.t) {
      case 'line': {
        const a = P(it.a), b = P(it.b);
        be.line(a[0], a[1], b[0], b[1], PENS[it.pen]);
        break;
      }
      case 'poly':
        be.poly(it.pts.map(P), it.closed, PENS[it.pen], it.fill);
        break;
      case 'circle': {
        const c = P(it.c);
        be.circle(c[0], c[1], it.r * k, PENS[it.pen], it.fill);
        break;
      }
      case 'mark': {
        const [x, y] = P(it.c);
        const r = it.size / 2;
        const pen: Pen = { width: 0.2, color: it.color };
        if (it.shape === 'dot') be.circle(x, y, r, null, it.color);
        else if (it.shape === 'square') be.poly([[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], true, null, it.color);
        else if (it.shape === 'cross') {
          be.line(x - r, y - r, x + r, y + r, pen);
          be.line(x - r, y + r, x + r, y - r, pen);
        } else if (it.shape === 'rod') {
          be.circle(x, y, r, { width: 0.3, color: it.color }, '#ffffff');
          be.circle(x, y, r * 0.4, null, it.color);
        } else if (it.shape === 'down') {
          be.circle(x, y, r, { width: 0.3, color: it.color }, '#ffffff');
          be.line(x - r * 0.7, y, x + r * 0.7, y, { width: 0.3, color: it.color });
          be.line(x, y - r * 0.7, x, y + r * 0.7, { width: 0.3, color: it.color });
        }
        break;
      }
      case 'text': {
        const [x, y] = P(it.p);
        be.text(x + (it.dx ?? 0), y + (it.dy ?? 0), it.text, it.size, it.anchor, it.color ?? '#111111', !!it.bold, 0);
        break;
      }
      case 'level': {
        const [x, y] = P(it.p);
        const s = 2.2;
        const pen = PENS.dim;
        be.poly([[x, y], [x - s / 2, y - s], [x + s / 2, y - s]], true, pen, '#ffffff');
        be.line(x - s / 2, y - s, x + 13, y - s, pen);
        be.text(x + 1.5, y - s - 0.8, it.text, 2.4, 'start', '#111111', false, 0);
        break;
      }
      case 'dim':
        drawDim(be, P(it.a), P(it.b), it.offset, it.text);
        break;
      case 'sectionMark': {
        const a = P(it.a), b = P(it.b);
        be.line(a[0], a[1], b[0], b[1], PENS.section);
        const v: [number, number] = [it.view[0], -it.view[1]];
        const vl = Math.hypot(v[0], v[1]) || 1;
        v[0] /= vl;
        v[1] /= vl;
        const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const dd: [number, number] = [(b[0] - a[0]) / dl, (b[1] - a[1]) / dl];
        for (const [e, sgn] of [[a, 1], [b, -1]] as [[number, number], number][]) {
          const e2: [number, number] = [e[0] + dd[0] * 4 * sgn, e[1] + dd[1] * 4 * sgn];
          be.line(e[0], e[1], e2[0], e2[1], { width: 0.7, color: PENS.section.color });
          // šípka smeru pohľadu
          const t: [number, number] = [e[0] + v[0] * 5, e[1] + v[1] * 5];
          be.line(e[0], e[1], t[0], t[1], { width: 0.35, color: PENS.section.color });
          be.poly([t, [t[0] - v[0] * 1.6 + v[1] * 0.8, t[1] - v[1] * 1.6 - v[0] * 0.8], [t[0] - v[0] * 1.6 - v[1] * 0.8, t[1] - v[1] * 1.6 + v[0] * 0.8]], true, null, PENS.section.color);
          be.text(e[0] + v[0] * 8, e[1] + v[1] * 8 + 1.2, it.label, 3.5, 'middle', PENS.section.color, true, 0);
        }
        break;
      }
    }
  }
  if (clipped) be.clipEnd?.();
}

function drawDim(be: Backend, a: [number, number], b: [number, number], off: number, text: string) {
  const pen = PENS.dim;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return;
  const d: [number, number] = [dx / L, dy / L];
  const n: [number, number] = [d[1], -d[0]];
  const A: [number, number] = [a[0] + n[0] * off, a[1] + n[1] * off];
  const B: [number, number] = [b[0] + n[0] * off, b[1] + n[1] * off];
  const sg = Math.sign(off) || 1;
  const gap = 1, over = 1.5;
  be.line(a[0] + n[0] * gap * sg, a[1] + n[1] * gap * sg, A[0] + n[0] * over * sg, A[1] + n[1] * over * sg, pen);
  be.line(b[0] + n[0] * gap * sg, b[1] + n[1] * gap * sg, B[0] + n[0] * over * sg, B[1] + n[1] * over * sg, pen);
  be.line(A[0] - d[0] * 1.5, A[1] - d[1] * 1.5, B[0] + d[0] * 1.5, B[1] + d[1] * 1.5, pen);
  const t = 1.1;
  for (const P of [A, B]) be.line(P[0] - (d[0] + n[0]) * t, P[1] - (d[1] + n[1]) * t, P[0] + (d[0] + n[0]) * t, P[1] + (d[1] + n[1]) * t, { width: 0.35, color: pen.color });
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang <= -90) ang += 180;
  // text nad kótovaciu čiaru (na stranu „hore“ v papieri)
  const up: [number, number] = [-Math.sin((ang * Math.PI) / 180), -Math.cos((ang * Math.PI) / 180)];
  const m: [number, number] = [(A[0] + B[0]) / 2 + up[0] * 0.9, (A[1] + B[1]) / 2 + up[1] * 0.9];
  be.text(m[0], m[1], text, 2.5, 'middle', '#111111', false, -ang);
}

// ------------------------------------------------------------------ SVG
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export class SvgBackend implements Backend {
  parts: string[] = [];
  private clipN = 0;
  private stroke(pen: Pen | null) {
    if (!pen) return 'stroke="none"';
    return `stroke="${pen.color}" stroke-width="${pen.width}"${pen.dash ? ` stroke-dasharray="${pen.dash.join(' ')}"` : ''} stroke-linecap="round" stroke-linejoin="round"`;
  }
  line(x1: number, y1: number, x2: number, y2: number, pen: Pen) {
    this.parts.push(`<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" ${this.stroke(pen)}/>`);
  }
  poly(pts: [number, number][], closed: boolean, pen: Pen | null, fill?: string) {
    const tag = closed ? 'polygon' : 'polyline';
    this.parts.push(`<${tag} points="${pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' ')}" fill="${fill ?? 'none'}" ${this.stroke(pen)}/>`);
  }
  circle(cx: number, cy: number, r: number, pen: Pen | null, fill?: string) {
    this.parts.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${fill ?? 'none'}" ${this.stroke(pen)}/>`);
  }
  text(x: number, y: number, s: string, size: number, anchor: string, color: string, bold: boolean, angle: number) {
    const tr = angle ? ` transform="rotate(${f(angle)} ${f(x)} ${f(y)})"` : '';
    this.parts.push(`<text x="${f(x)}" y="${f(y)}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${bold ? ' font-weight="bold"' : ''}${tr}>${esc(s)}</text>`);
  }
  clipStart(x: number, y: number, w: number, h: number) {
    const id = `clip${Date.now().toString(36)}${this.clipN++}`;
    this.parts.push(`<clipPath id="${id}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/></clipPath><g clip-path="url(#${id})">`);
  }
  clipEnd() {
    this.parts.push('</g>');
  }
}
const f = (x: number) => (Math.round(x * 100) / 100).toString();

/** Celý výkres ako SVG reťazec (pre náhľad na obrazovke). */
export function drawingToSvg(d: Drawing, scale: number, margin = 24): { svg: string; width: number; height: number } {
  const [W, H] = paperSize(d, scale);
  const be = new SvgBackend();
  renderDrawing(d, be, { scale, ox: margin, oy: margin });
  const w = W + 2 * margin, h = H + 2 * margin;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h)}" font-family="DejaVu Sans Condensed, Arial Narrow, Arial, sans-serif">${be.parts.join('')}</svg>`;
  return { svg, width: w, height: h };
}
