import { jsPDF } from 'jspdf';
import type { Project, SceneObject } from '../core/model/types';
import { type Drawing, type Pen, fitScale, fmtLen, PENS, COLORS } from '../core/drawing/types';
import { renderDrawing, paperSize, type Backend } from '../core/drawing/render';
import { roofPlanDrawing, sectionDrawing } from '../core/drawing/build';
import { computeSection } from '../core/section/section';
import { buildScene } from '../core/geometry/scene';
import { DistanceField } from '../core/rsm/distanceField';
import { objectAabb } from '../core/geometry/objects';
import { kindLabel, ROLE_MAP } from '../core/model/catalog';
import { snapshot, projectBounds } from '../ui/viewport/api';
import { currentRadius, resultIsCurrent, layerVisible } from '../state/store';
import { STATUS_LABEL } from '../core/rsm/types';
import { normIssues, normEditionText, moduleReadiness, MODULE_LABEL, VALIDITY_LABEL } from '../core/standards/norms';
import { APP_NAME, APP_VERSION } from '../core/version';

const FONT = 'DejaVu';

async function loadFonts(doc: jsPDF) {
  const base = (import.meta as any).env?.BASE_URL ?? './';
  const load = async (file: string) => {
    const r = await fetch(`${base}fonts/${file}`);
    if (!r.ok) throw new Error(`Nepodarilo sa načítať písmo ${file}`);
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const [reg, bold] = await Promise.all([load('DejaVuSansCondensed.ttf'), load('DejaVuSansCondensed-Bold.ttf')]);
  doc.addFileToVFS('DejaVuSansCondensed.ttf', reg);
  doc.addFont('DejaVuSansCondensed.ttf', FONT, 'normal');
  doc.addFileToVFS('DejaVuSansCondensed-Bold.ttf', bold);
  doc.addFont('DejaVuSansCondensed-Bold.ttf', FONT, 'bold');
  doc.setFont(FONT, 'normal');
}

const PT = 72 / 25.4; // mm → pt pre veľkosť písma

class PdfBackend implements Backend {
  constructor(private doc: jsPDF) {}
  private pen(p: Pen) {
    this.doc.setLineWidth(p.width);
    this.doc.setDrawColor(p.color);
    this.doc.setLineDashPattern(p.dash ?? [], 0);
  }
  line(x1: number, y1: number, x2: number, y2: number, pen: Pen) {
    this.pen(pen);
    this.doc.line(x1, y1, x2, y2);
  }
  poly(pts: [number, number][], closed: boolean, pen: Pen | null, fill?: string) {
    if (pts.length < 2) return;
    const deltas: [number, number][] = [];
    for (let i = 1; i < pts.length; i++) deltas.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    if (pen) this.pen(pen);
    if (fill) this.doc.setFillColor(fill);
    const style = fill && pen ? 'FD' : fill ? 'F' : 'S';
    this.doc.lines(deltas, pts[0][0], pts[0][1], [1, 1], style, closed);
  }
  circle(cx: number, cy: number, r: number, pen: Pen | null, fill?: string) {
    if (pen) this.pen(pen);
    if (fill) this.doc.setFillColor(fill);
    this.doc.circle(cx, cy, r, fill && pen ? 'FD' : fill ? 'F' : 'S');
  }
  text(x: number, y: number, s: string, size: number, anchor: 'start' | 'middle' | 'end', color: string, bold: boolean, angle: number) {
    const d = this.doc;
    d.setFont(FONT, bold ? 'bold' : 'normal');
    d.setFontSize(size * PT);
    d.setTextColor(color);
    if (!angle) {
      d.text(s, x, y, { align: anchor === 'start' ? 'left' : anchor === 'middle' ? 'center' : 'right' });
      return;
    }
    // otočený text – zarovnanie dopočítame ručne (uhol v smere hodinových ručičiek v papieri)
    const w = d.getTextWidth(s);
    const k = anchor === 'start' ? 0 : anchor === 'middle' ? 0.5 : 1;
    const a = (angle * Math.PI) / 180;
    d.text(s, x - Math.cos(a) * w * k, y - Math.sin(a) * w * k, { angle: -angle });
  }
  clipStart(x: number, y: number, w: number, h: number) {
    const d = this.doc as any;
    d.saveGraphicsState();
    d.rect(x, y, w, h, null);
    d.clip();
    d.discardPath();
  }
  clipEnd() {
    (this.doc as any).restoreGraphicsState();
  }
}

interface PageCtx {
  doc: jsPDF;
  W: number;
  H: number;
  /** Vnútorný rámček. */
  fx: number;
  fy: number;
  fw: number;
  fh: number;
  tbW: number;
  tbH: number;
}

function pageCtx(doc: jsPDF, paper: 'A3' | 'A4'): PageCtx {
  const W = paper === 'A3' ? 420 : 297, H = paper === 'A3' ? 297 : 210;
  return { doc, W, H, fx: 20, fy: 10, fw: W - 30, fh: H - 20, tbW: paper === 'A3' ? 180 : 165, tbH: paper === 'A3' ? 42 : 38 };
}

function frameAndTitle(c: PageCtx, p: Project, title: string, scaleText: string, drawingNo: string, pageNo: number, pages: number) {
  const d = c.doc;
  d.setLineDashPattern([], 0);
  d.setDrawColor('#000000');
  d.setLineWidth(0.7);
  d.rect(c.fx, c.fy, c.fw, c.fh);
  d.setLineWidth(0.25);
  d.rect(5, 5, c.W - 10, c.H - 10);
  // rohová pečiatka
  const x0 = c.fx + c.fw - c.tbW, y0 = c.fy + c.fh - c.tbH;
  d.setLineWidth(0.5);
  d.setFillColor('#ffffff');
  d.rect(x0, y0, c.tbW, c.tbH, 'FD');
  d.setLineWidth(0.2);
  const rows = [8, 8, 10, 8, 8];
  let y = y0;
  for (let i = 0; i < rows.length - 1; i++) {
    y += rows[i];
    d.line(x0, y, x0 + c.tbW, y);
  }
  const col = x0 + c.tbW * 0.55;
  d.line(col, y0, col, y0 + rows[0] + rows[1]);
  d.line(col, y0 + rows[0] + rows[1] + rows[2], col, y0 + c.tbH);
  const lab = (t: string, x: number, yy: number) => {
    d.setFont(FONT, 'normal');
    d.setFontSize(5.5);
    d.setTextColor('#555555');
    d.text(t, x + 1.2, yy + 2.4);
  };
  const val = (t: string, x: number, yy: number, size = 8, bold = false, maxW = 90) => {
    d.setFont(FONT, bold ? 'bold' : 'normal');
    d.setFontSize(size);
    d.setTextColor('#000000');
    const s = d.splitTextToSize(t || '—', maxW)[0];
    d.text(s, x + 1.2, yy + 6.4);
  };
  let yy = y0;
  lab('Projekt', x0, yy);
  val(p.name, x0, yy, 8, true, c.tbW * 0.55 - 3);
  lab('Číslo zákazky', col, yy);
  val(p.info.number, col, yy, 8, false, c.tbW * 0.45 - 3);
  yy += rows[0];
  lab('Miesto stavby / investor', x0, yy);
  val([p.info.address, p.info.investor].filter(Boolean).join(' – '), x0, yy, 7, false, c.tbW * 0.55 - 3);
  lab('Vypracoval', col, yy);
  val([p.info.designer, p.info.company].filter(Boolean).join(', '), col, yy, 7, false, c.tbW * 0.45 - 3);
  yy += rows[1];
  lab('Názov výkresu', x0, yy);
  d.setFont(FONT, 'bold');
  d.setFontSize(11);
  d.setTextColor('#000000');
  d.text(d.splitTextToSize(title, c.tbW - 4)[0], x0 + 1.2, yy + 8);
  yy += rows[2];
  const q = c.tbW / 4;
  const cells: [string, string][] = [
    ['Mierka', scaleText],
    ['Číslo výkresu', drawingNo],
    ['Formát', c.W === 420 ? 'A3' : 'A4'],
    ['Strana', `${pageNo} / ${pages}`],
  ];
  cells.forEach(([l, v], i) => {
    if (i) d.line(x0 + q * i, yy, x0 + q * i, yy + rows[3]);
    lab(l, x0 + q * i, yy);
    val(v, x0 + q * i, yy, 8, i < 2, q - 3);
  });
  yy += rows[3];
  lab('Dátum', x0, yy);
  val(p.info.date, x0, yy, 7);
  lab('Spracované programom', col, yy);
  val(`${APP_NAME} ${APP_VERSION}`, col, yy, 7);
}

function scaleBar(c: PageCtx, x: number, y: number, scale: number) {
  const d = c.doc;
  // dĺžka úseku tak, aby bol pruh asi 40–70 mm
  const nice = [0.5, 1, 2, 5, 10, 20, 50, 100, 200];
  let seg = 1;
  for (const n of nice) if ((n * 1000) / scale >= 10) {
    seg = n;
    break;
  }
  const segMm = (seg * 1000) / scale;
  d.setLineWidth(0.2);
  d.setDrawColor('#000000');
  d.setLineDashPattern([], 0);
  for (let i = 0; i < 5; i++) {
    d.setFillColor(i % 2 ? '#ffffff' : '#000000');
    d.rect(x + i * segMm, y, segMm, 1.6, 'FD');
  }
  d.setFont(FONT, 'normal');
  d.setFontSize(6.5);
  d.setTextColor('#000000');
  for (let i = 0; i <= 5; i++) d.text(String(Math.round(seg * i * 100) / 100), x + i * segMm, y + 4.4, { align: 'center' });
  d.text('m', x + 5 * segMm + 3, y + 1.6);
}

function legend(c: PageCtx, x: number, y: number, withLines = true) {
  const d = c.doc;
  const items: [string, string][] = [
    [COLORS.protected, 'geometricky chránená oblasť'],
    [COLORS.unprotected, 'nechránená oblasť'],
    [COLORS.review, 'miesto na ďalšie preverenie'],
    [COLORS.sphere, 'valivá guľa'],
    [COLORS.lps, 'zachytávacie prvky'],
  ];
  d.setFont(FONT, 'bold');
  d.setFontSize(7.5);
  d.setTextColor('#000000');
  d.text('Legenda', x, y);
  d.setFont(FONT, 'normal');
  d.setFontSize(7);
  items.forEach(([col, t], i) => {
    d.setFillColor(col);
    d.setDrawColor('#333333');
    d.setLineWidth(0.1);
    d.rect(x, y + 2 + i * 4.2, 3, 3, 'FD');
    d.text(t, x + 5, y + 4.4 + i * 4.2);
  });
  if (!withLines) return;
  const lines: [Pen, string][] = [
    [PENS.cut, 'obrys v reze'],
    [PENS.beyond, 'pohľad za rovinou rezu'],
    [PENS.lps, 'zachytávacie vedenie / tyč'],
    [PENS.down, 'zvod'],
    [PENS.earth, 'uzemnenie'],
    [PENS.envelope, 'obálka valivej gule'],
    [PENS.section, 'stopa rezu'],
  ];
  const x2 = x + 55;
  lines.forEach(([pen, t], i) => {
    d.setLineWidth(pen.width);
    d.setDrawColor(pen.color);
    d.setLineDashPattern(pen.dash ?? [], 0);
    d.line(x2, y + 3.5 + i * 4.2, x2 + 8, y + 3.5 + i * 4.2);
    d.setLineDashPattern([], 0);
    d.text(t, x2 + 10, y + 4.4 + i * 4.2);
  });
}

function drawingPage(c: PageCtx, dr: Drawing, title: string, forcedScale: number) {
  const d = c.doc;
  const top = c.fy + 16;
  const bottom = c.fy + c.fh - c.tbH - 4;
  const areaW = c.fw - 10, areaH = bottom - top;
  const scale = forcedScale > 0 ? forcedScale : fitScale(dr, areaW, areaH, 16);
  const [w, h] = paperSize(dr, scale);
  const ox = c.fx + 5 + Math.max(0, (areaW - w) / 2);
  const oy = top + Math.max(0, (areaH - h) / 2);
  // nadpis
  d.setFont(FONT, 'bold');
  d.setFontSize(14);
  d.setTextColor('#000000');
  d.text(title, c.fx + 6, c.fy + 9);
  const tw = d.getTextWidth(title);
  d.setFont(FONT, 'normal');
  d.setFontSize(9);
  d.text(`M 1:${scale}${dr.subtitle ? '   ·   ' + dr.subtitle : ''}`, c.fx + 10 + tw, c.fy + 9);
  d.setLineWidth(0.3);
  d.setDrawColor('#000000');
  d.line(c.fx + 6, c.fy + 11, c.fx + 10 + tw, c.fy + 11);
  // kresba (orezaná na plochu)
  const be = new PdfBackend(d);
  const clipW = Math.min(w, c.fx + c.fw - 5 - ox), clipH = Math.min(h, bottom - oy);
  const dr2: Drawing = { ...dr };
  if (clipW < w || clipH < h) {
    // výkres nevojde v zvolenej mierke – oreže sa
    dr2.max = [dr.min[0] + (clipW * scale) / 1000, dr.max[1]];
    dr2.min = [dr.min[0], dr.max[1] - (clipH * scale) / 1000];
  }
  renderDrawing(dr2, be, { scale, ox, oy });
  scaleBar(c, c.fx + 6, c.fy + c.fh - 9, scale);
  legend(c, c.fx + 6, c.fy + c.fh - c.tbH + 1);
  return scale;
}

/** Jednoduchý tokový zápis textu do stĺpcov. */
class Writer {
  x: number;
  y: number;
  col = 0;
  constructor(
    private c: PageCtx,
    private cols: number,
    private top: number,
    private bottom: number,
    private newPage: () => void,
  ) {
    this.x = this.colX(0);
    this.y = top;
  }
  get colW() {
    return (this.c.fw - 12 - (this.cols - 1) * 8) / this.cols;
  }
  colX(i: number) {
    return this.c.fx + 6 + i * (this.colW + 8);
  }
  ensure(h: number) {
    if (this.y + h <= this.bottom) return;
    this.col++;
    if (this.col >= this.cols) {
      this.newPage();
      this.col = 0;
    }
    this.x = this.colX(this.col);
    this.y = this.top;
  }
  heading(t: string) {
    this.ensure(12);
    const d = this.c.doc;
    this.y += 3;
    d.setFont(FONT, 'bold');
    d.setFontSize(10.5);
    d.setTextColor('#000000');
    d.text(t, this.x, this.y);
    d.setLineWidth(0.25);
    d.setDrawColor('#000000');
    d.setLineDashPattern([], 0);
    d.line(this.x, this.y + 1.2, this.x + this.colW, this.y + 1.2);
    this.y += 6;
  }
  kv(k: string, v: string, color?: string) {
    const d = this.c.doc;
    d.setFontSize(8.5);
    const lw = this.colW * 0.42;
    d.setFont(FONT, 'normal');
    const lines = d.splitTextToSize(v || '—', this.colW - lw - 2) as string[];
    const klines = d.splitTextToSize(k, lw - 2) as string[];
    const n = Math.max(lines.length, klines.length);
    this.ensure(n * 3.8 + 0.6);
    d.setTextColor('#444444');
    d.text(klines, this.x, this.y);
    d.setTextColor(color ?? '#000000');
    d.text(lines, this.x + lw, this.y);
    this.y += n * 3.8 + 0.6;
  }
  para(t: string, size = 8.5, bullet = false) {
    const d = this.c.doc;
    d.setFont(FONT, 'normal');
    d.setFontSize(size);
    d.setTextColor('#000000');
    const ind = bullet ? 3.5 : 0;
    const lines = d.splitTextToSize(t, this.colW - ind) as string[];
    const lh = size * 0.42;
    this.ensure(lines.length * lh + 1);
    if (bullet) d.text('•', this.x, this.y);
    d.text(lines, this.x + ind, this.y);
    this.y += lines.length * lh + 1;
  }
  space(h = 2) {
    this.y += h;
  }
}

export interface PdfProgress {
  (msg: string): void;
}

function objectsSummary(objs: SceneObject[]) {
  return objs.map((o) => {
    const b = objectAabb(o);
    return { o, top: b.max[2] };
  });
}

export type PdfJobKind = 'report' | 'views' | 'plan' | 'section' | 'equipment' | 'places' | 'norms' | 'defects';

export interface PdfJob {
  kind: PdfJobKind;
  arg?: any;
  /** Názov výkresu / prílohy. */
  title: string;
}

const isStation = (p: Project) => p.mode === 'substation';

/** Zoznam výkresov a príloh dokumentácie v poradí (číslo výkresu = poradie + 1). */
export function pdfJobs(p: Project): PdfJob[] {
  const inc = p.pdf.include;
  const st = isStation(p);
  const jobs: PdfJob[] = [];
  if (inc.report) jobs.push({ kind: 'report', title: 'Technická správa' });
  if (inc.view3d || inc.viewLps || inc.viewSphere || inc.viewResult) jobs.push({ kind: 'views', title: '3D pohľady' });
  if (inc.roofPlan) jobs.push({ kind: 'plan', title: st ? 'Situácia – pôdorys rozmiestnenia zariadení a zachytávačov' : 'Pôdorys strechy' });
  if (inc.sections) for (const s of p.sections.filter((s) => s.includeInPdf)) jobs.push({ kind: 'section', arg: s, title: `Rez ${s.label}-${s.label}${s.name ? ` – ${s.name}` : ''}` });
  if (inc.equipment && p.result) jobs.push({ kind: 'equipment', title: st ? 'Zoznam zariadení a vyhodnotenie ochrany' : 'Zoznam objektov a vyhodnotenie ochrany' });
  if (inc.places && p.result) jobs.push({ kind: 'places', title: 'Zoznam zistených nechránených miest' });
  if (inc.norms) jobs.push({ kind: 'norms', title: 'Použité normy a ich vydania' });
  if (inc.defects) jobs.push({ kind: 'defects', title: 'Zoznam zistených nedostatkov' });
  if (!jobs.length) jobs.push({ kind: 'report', title: 'Technická správa' });
  return jobs;
}

/** Zistené nedostatky projektu (ochrana pred bleskom, podklady, stav posúdenia). */
export function projectDefects(p: Project): { severity: 'bad' | 'rev' | 'info'; text: string }[] {
  const out: { severity: 'bad' | 'rev' | 'info'; text: string }[] = [];
  const res = p.result;
  const st = isStation(p);
  if (!res) out.push({ severity: 'bad', text: 'Výpočet metódou valivej gule nebol vykonaný – ochrana pred bleskom nie je preukázaná.' });
  else {
    if (!resultIsCurrent(p)) out.push({ severity: 'bad', text: 'Výsledok výpočtu nie je aktuálny – model alebo nastavenia sa po výpočte zmenili. Výpočet je potrebné zopakovať.' });
    for (const o of res.perObject.filter((x) => x.unprotected > 0)) {
      const pl = res.places.filter((x) => x.objectId === o.objectId && x.status === 2);
      out.push({ severity: 'bad', text: `${st ? 'Zariadenie' : 'Objekt'} „${o.objectName}“ nie je dostatočne chránené: ${pl.length} nechránených miest (${pl.map((x) => x.id).join(', ')}), nechránená plocha ${fmtLen(o.areaUnprotected)} m².` });
    }
    for (const o of res.perObject.filter((x) => !x.unprotected && x.review > 0)) out.push({ severity: 'rev', text: `${st ? 'Zariadenie' : 'Objekt'} „${o.objectName}“ má miesta s malou rezervou ochrany – odporúča sa preveriť.` });
  }
  const prop = p.objects.filter((o) => o.layerId === 'navrh');
  if (prop.length) out.push({ severity: 'rev', text: `Model obsahuje ${prop.length} automaticky navrhnutých stožiarov (${prop.map((o) => o.name.split(' ')[0]).join(', ')}) – ide o návrh na posúdenie, nie o schválené normové riešenie.` });
  for (const n of p.norms) {
    const iss = normIssues(n);
    if (iss.length) out.push({ severity: n.module === 'rsm' ? 'rev' : 'info', text: `${n.designation}: ${iss.join('; ')}.` });
  }
  if (st) {
    for (const m of ['clearances', 'earthing'] as const) {
      const r = moduleReadiness(p.norms, m);
      out.push({
        severity: 'info',
        text: `${MODULE_LABEL[m]}: ${r.ready ? 'normové podklady sú overené – posúdenie bude doplnené v ďalšej etape programu.' : 'posúdenie nebolo vykonané – chýbajú overené normové podklady.'} Záver „vyhovuje“ sa pre túto oblasť nevydáva.`,
      });
    }
    const s = p.substation;
    if (s.nominalVoltageKv == null || s.highestVoltageKv == null) out.push({ severity: 'info', text: 'Nie sú zadané napäťové parametre stanice (Un, Um) – potrebné pre kontrolu elektrických vzdialeností.' });
  }
  return out;
}

/** Vytvorí technickú dokumentáciu v PDF (všetky výkresy alebo vybrané podľa poradia). */
export async function exportPdf(p: Project, onProgress: PdfProgress = () => {}, opts: { only?: number[] } = {}): Promise<Blob> {
  const paper = p.pdf.paper;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: paper.toLowerCase(), compress: true });
  onProgress('Načítavam písma…');
  await loadFonts(doc);
  const c = pageCtx(doc, paper);
  const inc = p.pdf.include;
  const res = p.result;
  const current = resultIsCurrent(p);
  const R = currentRadius(p);
  const prefix = p.info.drawingPrefix || 'BL';
  const st = isStation(p);
  const all = pdfJobs(p);
  const jobs = all.map((j, i) => ({ ...j, no: `${prefix}-${String(i + 1).padStart(2, '0')}` })).filter((_, i) => !opts.only || opts.only.includes(i));
  let pageNo = 0;
  const marks: { page: number; title: string; scale: string; no: string }[] = [];
  const mark = (title: string, scale: string, no: string) => marks.push({ page: pageNo, title, scale, no });
  const visibleObject = (o: SceneObject) => layerVisible(p, o.layerId);

  /** Tabuľková príloha cez viac strán. */
  const tablePages = (title: string, no: string, cols: [string, number][], rows: { cells: string[]; color?: string; colorCols?: number }[], empty: string) => {
    let y = 0;
    const header = () => {
      doc.setFont(FONT, 'bold');
      doc.setFontSize(14);
      doc.setTextColor('#000000');
      doc.text(title.toUpperCase(), c.fx + 6, c.fy + 9);
      y = c.fy + 18;
      let x = c.fx + 6;
      doc.setFontSize(7.5);
      doc.setFillColor('#e9ecef');
      doc.rect(x, y - 4, cols.reduce((a, b) => a + b[1], 0), 6, 'F');
      for (const [h, wdt] of cols) {
        doc.text(h, x + 1, y);
        x += wdt;
      }
      y += 6;
    };
    header();
    const bottom = c.fy + c.fh - c.tbH - 6;
    if (!rows.length) {
      doc.setFont(FONT, 'normal');
      doc.setFontSize(10);
      doc.setTextColor(COLORS.protected);
      doc.text(empty, c.fx + 6, y + 4);
    }
    for (const r of rows) {
      doc.setFont(FONT, 'normal');
      doc.setFontSize(7.5);
      const wrapped = r.cells.map((t, i) => (doc.splitTextToSize(t, cols[i][1] - 2) as string[]).slice(0, 4));
      const h = Math.max(...wrapped.map((w) => w.length)) * 3.4 + 1.6;
      if (y + h > bottom) {
        mark(title, '—', no);
        doc.addPage(paper.toLowerCase(), 'landscape');
        pageNo++;
        header();
      }
      let x = c.fx + 6;
      wrapped.forEach((t, i) => {
        doc.setTextColor(r.color && i < (r.colorCols ?? 2) ? r.color : '#000000');
        doc.text(t, x + 1, y);
        x += cols[i][1];
      });
      doc.setDrawColor('#dddddd');
      doc.setLineWidth(0.1);
      doc.line(c.fx + 6, y + h - 3.4, x, y + h - 3.4);
      y += h;
    }
    mark(title, '—', no);
  };

  for (const job of jobs) {
    if (pageNo > 0) doc.addPage(paper.toLowerCase(), 'landscape');
    pageNo++;
    if (job.kind === 'report') {
      onProgress('Technická správa…');
      const no = job.no;
      const title = st ? 'Ochrana elektrickej stanice pred bleskom – metóda valivej gule' : 'Vyhodnotenie ochrany pred bleskom – metóda valivej gule';
      doc.setFont(FONT, 'bold');
      doc.setFontSize(15);
      doc.setTextColor('#000000');
      doc.text(title.toUpperCase(), c.fx + 6, c.fy + 10);
      const w = new Writer(c, paper === 'A3' ? 3 : 2, c.fy + 18, c.fy + c.fh - c.tbH - 6, () => {
        mark('Technická správa', '—', no);
        doc.addPage(paper.toLowerCase(), 'landscape');
        pageNo++;
      });
      w.heading('1. Identifikačné údaje');
      w.kv('Názov projektu', p.name);
      w.kv('Číslo zákazky', p.info.number);
      w.kv('Druh stavby', p.info.buildingType);
      w.kv('Miesto stavby', p.info.address);
      w.kv('Investor', p.info.investor);
      w.kv('Vypracoval', [p.info.designer, p.info.company].filter(Boolean).join(', '));
      w.kv('Dátum', p.info.date);
      if (p.info.description) w.para(p.info.description);
      w.heading(st ? '2. Základné údaje o elektrickej stanici' : '2. Základné údaje o stavbe');
      const { min, max } = projectBounds({ ...p, lps: [] });
      if (st) {
        const s = p.substation;
        const kv = (v: number | null) => (v == null ? 'nezadané' : `${v} kV`);
        w.kv('Druh stanice', s.stationType || 'nezadané');
        w.kv('Vyhotovenie', s.installation === 'outdoor' ? 'vonkajšie' : s.installation === 'indoor' ? 'vnútorné' : 'nezadané');
        w.kv('Menovité napätie Un', kv(s.nominalVoltageKv));
        w.kv('Najvyššie napätie Um', kv(s.highestVoltageKv));
        w.kv('Atmosférické impulzné výdržné napätie', kv(s.lightningImpulseKv));
        w.kv('Spínacie impulzné výdržné napätie', kv(s.switchingImpulseKv));
        if (s.equipmentType) w.kv('Druh zariadenia / izolácia', s.equipmentType);
      }
      w.kv('Pôdorysné rozmery', `${fmtLen(max[0] - min[0])} × ${fmtLen(max[1] - min[1])} m`);
      w.kv(st ? 'Najvyšší bod zariadení' : 'Najvyšší bod stavby', `${fmtLen(max[2], 3)} m nad terénom (${fmtLen(p.calc.groundLevel, 3)} m)`);
      w.kv(st ? 'Počet zariadení a objektov' : 'Počet objektov', String(p.objects.length));
      for (const { o, top } of objectsSummary(p.objects).slice(0, 40)) {
        w.para(`${o.name} – ${kindLabel(o.kind)}, ${fmtLen(o.width)} × ${fmtLen(o.length)} × ${fmtLen(o.height)} m, horná hrana ${fmtLen(top, 3)} m${o.naturalAirTermination ? ', náhodná zachytávacia sústava' : ''}${!o.protect ? ', nevyhodnocuje sa' : ''}`, 7.5, true);
      }
      if (p.objects.length > 40) w.para(`… a ďalších ${p.objects.length - 40} objektov`, 7.5);
      w.heading('3. Zachytávacia sústava');
      const masts = p.objects.filter((o) => o.naturalAirTermination);
      if (masts.length) {
        w.kv(st ? 'Zachytávacie stožiare a náhodné zachytávače' : 'Náhodné zachytávacie sústavy', `${masts.length} ks`);
        for (const m of masts.slice(0, 30)) {
          const b = objectAabb(m);
          w.para(`${m.name}: ${kindLabel(m.kind)}, päta [${m.position.map((x) => fmtLen(x)).join('; ')}] m, hrot ${fmtLen(b.max[2], 3)} m${m.layerId === 'navrh' ? ' – NÁVRH NA POSÚDENIE' : ''}`, 7.5, true);
        }
      }
      if (p.meshes.length) w.kv('Mrežové sústavy', p.meshes.map((m) => `${m.name} (${m.faces.length} plôch, oko ${m.spacing} m)`).join('; '));
      const rods = p.lps.filter((e) => e.type === 'rod');
      w.kv('Zachytávacie tyče', `${rods.length} ks`);
      for (const r of rods.slice(0, 30)) if (r.type === 'rod') w.para(`${r.name}: päta [${r.base.map((x) => fmtLen(x)).join('; ')}] m, dĺžka ${fmtLen(r.height)} m, hrot ${fmtLen(r.base[2] + r.height, 3)} m, ${r.material}`, 7.5, true);
      const byRole = new Map<string, { n: number; L: number }>();
      for (const e of p.lps) {
        if (e.type !== 'conductor') continue;
        let L = 0;
        for (let i = 0; i + 1 < e.points.length; i++) L += Math.hypot(e.points[i + 1][0] - e.points[i][0], e.points[i + 1][1] - e.points[i][1], e.points[i + 1][2] - e.points[i][2]);
        const k = ROLE_MAP[e.role].label;
        const cur = byRole.get(k) ?? { n: 0, L: 0 };
        byRole.set(k, { n: cur.n + 1, L: cur.L + L });
      }
      for (const [k, v] of byRole) w.kv(k, `${v.n} ks, spolu ${fmtLen(v.L, 1)} m`);
      w.kv('Podpery vedení', `${p.lps.filter((e) => e.type === 'support').length} ks`);
      w.heading('4. Výpočtové nastavenia a normové podklady');
      w.kv('Metóda', 'valivá guľa – geometrická kontrola v 3D');
      if (res?.stats.nMesh) w.kv('Mrežová metóda', `plochy pokryté mrežou s okom podľa triedy LPS (${res.stats.nMesh} kontrolných bodov)`);
      w.kv('Norma', p.standard.id);
      w.kv('Vydanie', res?.standardEdition ?? p.standard.edition);
      w.kv('Trieda LPS', `LPS ${res?.lpsClass ?? p.calc.lpsClass}`);
      w.kv('Polomer valivej gule', `R = ${res?.radius ?? R} m${p.calc.radiusOverride != null ? ' (zadaný ručne)' : ''}`);
      const cs = res?.settings ?? p.calc;
      w.kv('Rozostup kontrolných bodov', `${cs.sampleSpacing} m`);
      w.kv('Výpočtová tolerancia', `${cs.tolerance} m`);
      w.kv('Pásmo na preverenie', `${cs.reviewBand} m`);
      w.kv('Smerov na kontrolný bod', String(cs.directionSamples));
      w.kv('Zvislé steny', cs.evaluateWalls ? 'vyhodnocované' : 'nevyhodnocované');
      if (res) {
        w.kv('Dátum výpočtu', new Date(res.createdAt).toLocaleString('sk'));
        w.kv('Verzia programu', res.appVersion);
        w.kv('Odtlačok vstupov', res.inputHash);
      }
      w.heading('5. Výsledok vyhodnotenia');
      if (!res) w.para('Výpočet metódou valivej gule nebol vykonaný.', 9);
      else {
        if (!current) w.para('UPOZORNENIE: model alebo nastavenia sa po výpočte zmenili – výsledok nemusí zodpovedať aktuálnemu stavu.', 8.5);
        w.kv('Kontrolných bodov', String(res.stats.nPoints));
        w.kv('Chránené', String(res.stats.nProtected), COLORS.protected);
        w.kv('Na preverenie', `${res.stats.nReview} (plocha ${fmtLen(res.stats.areaReview)} m²)`, COLORS.review);
        w.kv('Nechránené', `${res.stats.nUnprotected} (plocha ${fmtLen(res.stats.areaUnprotected)} m²)`, COLORS.unprotected);
        const nBad = res.places.filter((x) => x.status === 2).length;
        const nRev = res.places.filter((x) => x.status === 1).length;
        if (st) {
          const eqBad = res.perObject.filter((x) => x.unprotected > 0);
          w.kv('Nedostatočne chránené zariadenia', eqBad.length ? `${eqBad.length}: ${eqBad.map((x) => x.objectName).join(', ')}` : 'žiadne', eqBad.length ? COLORS.unprotected : COLORS.protected);
        }
        w.space(1);
        w.para(
          nBad
            ? `Záver: zistených ${nBad} nechránených miest (zoznam v prílohe). Zachytávaciu sústavu je potrebné doplniť alebo upraviť a výpočet zopakovať.`
            : nRev
              ? `Záver: nezistené žiadne nechránené miesto; ${nRev} miest s malou rezervou odporúčame preveriť.`
              : 'Záver: všetky vyhodnocované časti stavby sú geometricky chránené zachytávacou sústavou.',
          9,
        );
      }
      if (st) {
        w.heading('6. Rozsah posúdenia');
        w.kv('Ochrana pred bleskom', `${p.standard.id} – metóda valivej gule: ${res ? 'vykonané' : 'nevykonané'}`);
        for (const m of ['clearances', 'earthing'] as const) {
          const r = moduleReadiness(p.norms, m);
          const n = p.norms.find((x) => x.module === m);
          w.kv(MODULE_LABEL[m], `${n ? normEditionText(n) : '—'}: nevykonané${r.ready ? '' : ' – chýbajú overené normové podklady'}; záver „vyhovuje“ sa nevydáva`);
        }
        w.para('Požiadavky na elektrickú inštaláciu (STN EN IEC 61936-1) a na uzemnenie (STN EN 50522) sa posudzujú oddelene od ochrany pred bleskom (STN EN IEC 62305).', 7.5, true);
      }
      w.heading(st ? '7. Predpoklady a obmedzenia' : '6. Predpoklady a obmedzenia');
      for (const a of res?.assumptions ?? []) w.para(a, 7.5, true);
      w.para(
        st
          ? 'Výsledok je geometrické vyhodnotenie modelu. Za správnosť vstupov, voľbu triedy LPS a posúdenie ostatných požiadaviek (elektrické a bezpečnostné vzdialenosti, uzemnenie, dostatočná vzdialenosť, zvody, materiály) zodpovedá projektant.'
          : 'Výsledok je geometrické vyhodnotenie modelu. Za správnosť vstupov, voľbu triedy LPS a posúdenie ostatných požiadaviek normy (dostatočná vzdialenosť, zvody, uzemnenie, materiály) zodpovedá projektant.',
        7.5,
        true,
      );
      legend(c, c.fx + 6, c.fy + c.fh - c.tbH + 1);
      mark('Technická správa', '—', no);
    } else if (job.kind === 'views') {
      const no = job.no;
      const views: [boolean, Parameters<typeof snapshot>[1], string][] = [
        [inc.view3d, 'model', st ? 'Celkový 3D pohľad na elektrickú stanicu' : 'Celkový 3D pohľad na budovu'],
        [inc.viewLps, 'lps', '3D pohľad na zachytávaciu sústavu'],
        [inc.viewSphere, 'sphere', 'Zobrazenie valivej gule'],
        [inc.viewResult, 'result', 'Farebné vyhodnotenie chránených a nechránených častí'],
      ];
      const list = views.filter((v) => v[0]);
      const cols = list.length > 1 ? 2 : 1, rows = Math.ceil(list.length / cols);
      const top = c.fy + 14, bottom = c.fy + c.fh - c.tbH - 4;
      const cellW = (c.fw - 12 - (cols - 1) * 6) / cols, cellH = (bottom - top - (rows - 1) * 6) / rows;
      doc.setFont(FONT, 'bold');
      doc.setFontSize(14);
      doc.setTextColor('#000000');
      doc.text('3D POHĽADY', c.fx + 6, c.fy + 9);
      for (let i = 0; i < list.length; i++) {
        const [, mode, label] = list[i];
        onProgress(`3D pohľad: ${label}…`);
        await new Promise((r) => setTimeout(r, 30));
        const ratio = cellW / (cellH - 6);
        const img = snapshot(p, mode, { width: 1800, height: Math.round(1800 / ratio) });
        const x = c.fx + 6 + (i % cols) * (cellW + 6), y = top + Math.floor(i / cols) * (cellH + 6);
        doc.setFont(FONT, 'bold');
        doc.setFontSize(9);
        doc.text(label, x, y + 3.5);
        if (img) doc.addImage(img, 'JPEG', x, y + 5, cellW, cellH - 6);
        doc.setLineWidth(0.2);
        doc.setDrawColor('#999999');
        doc.rect(x, y + 5, cellW, cellH - 6);
        if (mode === 'sphere') {
          doc.setFont(FONT, 'normal');
          doc.setFontSize(7.5);
          doc.text(`R = ${R} m (LPS ${p.calc.lpsClass})`, x + 2, y + cellH - 3);
        }
      }
      legend(c, c.fx + 6, c.fy + c.fh - c.tbH + 1, false);
      mark('3D pohľady', 'bez mierky', no);
    } else if (job.kind === 'plan') {
      onProgress(st ? 'Situácia…' : 'Pôdorys strechy…');
      const dr = roofPlanDrawing(p.objects, p.lps, { result: res, sections: p.sections, visibleObject, visibleLps: (e) => layerVisible(p, e.layerId) });
      const sc = drawingPage(c, dr, st ? 'SITUÁCIA – ROZMIESTNENIE ZARIADENÍ A ZACHYTÁVAČOV' : 'PÔDORYS STRECHY', p.pdf.roofPlanScale);
      mark(job.title, `1:${sc}`, job.no);
    } else if (job.kind === 'section') {
      const s = job.arg;
      onProgress(`Rez ${s.label}-${s.label}…`);
      await new Promise((r) => setTimeout(r, 10));
      const scene = buildScene(p.objects, p.lps);
      const field = new DistanceField(scene, p.calc.groundLevel);
      const sd = computeSection(s, p.objects, p.lps, { radius: R, groundLevel: p.calc.groundLevel, result: res, scene, field });
      const dr = sectionDrawing(sd);
      const sc = drawingPage(c, dr, `REZ ${s.label}-${s.label}`, s.pdfScale);
      mark(job.title, `1:${sc}`, job.no);
    } else if (job.kind === 'equipment' && res) {
      onProgress('Zoznam zariadení…');
      const rows = res.perObject
        .slice()
        .sort((a, b) => b.unprotected - a.unprotected || b.review - a.review)
        .map((o) => {
          const obj = p.objects.find((x) => x.id === o.objectId);
          const top = obj ? objectAabb(obj).max[2] : NaN;
          const stt = o.unprotected ? 'nechránené' : o.review ? 'na preverenie' : 'chránené';
          return {
            cells: [o.objectName, stt, obj ? kindLabel(obj.kind) : '—', Number.isFinite(top) ? fmtLen(top, 2) : '—', String(o.points), String(o.unprotected), String(o.review), `${fmtLen(o.area, 1)} / ${fmtLen(o.areaUnprotected, 2)}`],
            color: o.unprotected ? COLORS.unprotected : o.review ? COLORS.review : COLORS.protected,
          };
        });
      const masts = p.objects.filter((o) => o.naturalAirTermination);
      for (const m of masts)
        rows.push({
          cells: [m.name, m.layerId === 'navrh' ? 'NÁVRH NA POSÚDENIE' : 'zachytávač', kindLabel(m.kind), fmtLen(objectAabb(m).max[2], 2), '—', '—', '—', '—'],
          color: m.layerId === 'navrh' ? '#8e5be8' : '#8a6d00',
        });
      tablePages(
        job.title,
        job.no,
        [['Označenie', 70], ['Stav', 32], ['Druh', 66], ['Horná hrana [m]', 26], ['Bodov', 16], ['Nechr.', 16], ['Prever.', 16], ['Plocha / nechránená [m²]', 40]],
        rows,
        'Bez vyhodnocovaných objektov.',
      );
    } else if (job.kind === 'norms') {
      onProgress('Použité normy…');
      const rows = p.norms.map((n) => {
        const iss = normIssues(n);
        return {
          cells: [normEditionText(n), n.title, VALIDITY_LABEL[n.validity], MODULE_LABEL[n.module], n.scope, iss.length ? `neúplné: ${iss.join('; ')}` : 'overené'],
          color: iss.length ? COLORS.review : '#000000',
          colorCols: 1,
        };
      });
      rows.push({ cells: [`${p.standard.id} – parametre`, p.standard.edition, '—', MODULE_LABEL.rsm, (['I', 'II', 'III', 'IV'] as const).map((k) => `LPS ${k}: R = ${p.standard.classes[k].sphereRadius} m, oko ${p.standard.classes[k].meshSize} m`).join('; '), 'snímka v projekte'], color: '#000000', colorCols: 0 });
      tablePages(job.title, job.no, [['Označenie vydania', 52], ['Názov', 80], ['Platnosť', 30], ['Väzba na modul', 50], ['Rozsah použitia', 70], ['Stav podkladov', 75]], rows, '—');
    } else if (job.kind === 'defects') {
      onProgress('Zoznam nedostatkov…');
      const d = projectDefects(p);
      const col = { bad: COLORS.unprotected, rev: COLORS.review, info: '#333333' };
      const lab = { bad: 'nedostatok', rev: 'na preverenie', info: 'upozornenie' };
      tablePages(job.title, job.no, [['Č.', 10], ['Závažnosť', 28], ['Popis', 300]], d.map((x, i) => ({ cells: [String(i + 1), lab[x.severity], x.text], color: col[x.severity] })), 'Nezistené žiadne nedostatky.');
    } else if (job.kind === 'places' && res) {
      onProgress('Zoznam nechránených miest…');
      const no = job.no;
      const title = 'Zoznam zistených nechránených miest';
      const cols: [string, number][] = [
        ['ID', 12], ['Stav', 24], ['Objekt', 60], ['Miesto', 28], ['Bodov', 14], ['Plocha / hrana', 24], ['Výška [m]', 26], ['Ťažisko x; y; z [m]', 52], ['Rezerva [m]', 20], ['Stred gule x; y; z [m]', 52],
      ];
      let y = 0;
      const header = () => {
        doc.setFont(FONT, 'bold');
        doc.setFontSize(14);
        doc.setTextColor('#000000');
        doc.text(title.toUpperCase(), c.fx + 6, c.fy + 9);
        y = c.fy + 18;
        let x = c.fx + 6;
        doc.setFontSize(7.5);
        doc.setFillColor('#e9ecef');
        doc.rect(x, y - 4, cols.reduce((a, b) => a + b[1], 0), 6, 'F');
        for (const [h, wdt] of cols) {
          doc.text(h, x + 1, y);
          x += wdt;
        }
        y += 6;
      };
      header();
      const bottom = c.fy + c.fh - c.tbH - 6;
      if (!res.places.length) {
        doc.setFont(FONT, 'normal');
        doc.setFontSize(10);
        doc.setTextColor(COLORS.protected);
        doc.text('Nezistené žiadne nechránené miesta ani miesta na preverenie.', c.fx + 6, y + 4);
      }
      for (const pl of res.places) {
        if (y > bottom) {
          mark(title, '—', no);
          doc.addPage(paper.toLowerCase(), 'landscape');
          pageNo++;
          header();
        }
        let x = c.fx + 6;
        const f = (v: number) => fmtLen(v, 2);
        const cells = [
          pl.id,
          STATUS_LABEL[pl.status],
          pl.objectName,
          pl.location,
          String(pl.count),
          pl.area > 0 ? `${f(pl.area)} m²` : pl.edgeLength > 0 ? `${f(pl.edgeLength)} m` : 'bod',
          `${f(pl.min[2])} – ${f(pl.max[2])}`,
          pl.centroid.map(f).join('; '),
          pl.status === 2 ? '0 (dotyk)' : fmtLen(pl.worstDepth, 3),
          pl.sphereCenter.map(f).join('; '),
        ];
        doc.setFont(FONT, 'normal');
        doc.setFontSize(7.5);
        cells.forEach((t, i) => {
          doc.setTextColor(i < 2 ? (pl.status === 2 ? COLORS.unprotected : COLORS.review) : '#000000');
          doc.text(doc.splitTextToSize(t, cols[i][1] - 2)[0], x + 1, y);
          x += cols[i][1];
        });
        doc.setDrawColor('#dddddd');
        doc.setLineWidth(0.1);
        doc.line(c.fx + 6, y + 1.5, x, y + 1.5);
        y += 5;
      }
      mark(title, '—', no);
    }
  }
  // rámčeky a pečiatky až po zistení celkového počtu strán
  const total = doc.getNumberOfPages();
  for (const m of marks) {
    doc.setPage(m.page);
    frameAndTitle(c, p, m.title, m.scale, m.no, m.page, total);
  }
  onProgress('Ukladám PDF…');
  return doc.output('blob');
}
