/**
 * Spoločná databáza normových podkladov.
 *
 * Každá norma má označenie, vydanie, platnosť, evidenciu zmien a opráv, rozsah použitia,
 * zoznam výpočtových parametrov/tabuliek a väzbu na výpočtový modul. Hodnoty sú dáta – dajú sa
 * upraviť, exportovať a importovať bez zásahu do programu.
 *
 * Zásada: program nedopĺňa normové hodnoty odhadom. Parametre a tabuľky, ktoré nie sú vyplnené
 * a projektantom overené podľa platného vydania normy, sa považujú za nedostupné – modul,
 * ktorý ich potrebuje, nesmie vydať výsledok „vyhovuje“.
 */

export type NormModule = 'rsm' | 'clearances' | 'earthing';

export const MODULE_LABEL: Record<NormModule, string> = {
  rsm: 'Ochrana pred bleskom – metóda valivej gule',
  clearances: 'Kontrola elektrických a bezpečnostných vzdialeností',
  earthing: 'Uzemnenie elektrickej stanice',
};

export type NormValidity = 'valid' | 'withdrawn' | 'unverified';

export const VALIDITY_LABEL: Record<NormValidity, string> = {
  valid: 'platná (overené projektantom)',
  withdrawn: 'zrušená / nahradená',
  unverified: 'neoverené',
};

export interface NormAmendment {
  /** Označenie zmeny/opravy, napr. „/A1“, „/AC“. */
  designation: string;
  year: string;
  note: string;
}

export interface NormParam {
  key: string;
  label: string;
  unit: string;
  /** null = nezadané. */
  value: number | null;
  /** Článok / tabuľka normy, z ktorej hodnota pochádza. */
  source: string;
  /** Hodnotu overil projektant podľa platného vydania normy. */
  verified: boolean;
}

export interface NormTableColumn {
  key: string;
  label: string;
  unit: string;
}

export interface NormTable {
  key: string;
  label: string;
  columns: NormTableColumn[];
  rows: Record<string, number | null>[];
  /** Článok / tabuľka / obrázok normy. */
  source: string;
  verified: boolean;
  note: string;
}

export interface NormRecord {
  id: string;
  /** Označenie, napr. „STN EN IEC 61936-1“. */
  designation: string;
  title: string;
  /** Rok vydania slovenskej normy (prázdne = nezadané). */
  year: string;
  validity: NormValidity;
  amendments: NormAmendment[];
  /** Rozsah použitia v programe. */
  scope: string;
  module: NormModule;
  /** Parametre sú uložené v tabuľke tried LPS (normová databáza valivej gule). */
  usesLpsClassTable?: boolean;
  params: NormParam[];
  tables: NormTable[];
  note: string;
}

const tbl = (key: string, label: string, columns: NormTableColumn[], note: string): NormTable => ({
  key,
  label,
  columns,
  rows: [],
  source: '',
  verified: false,
  note,
});

/**
 * Predvolené záznamy obsahujú iba štruktúru (čo modul potrebuje), nie normové hodnoty –
 * tie doplní projektant z platného slovenského vydania (alebo ich importuje zo súboru).
 */
export const DEFAULT_NORMS: NormRecord[] = [
  {
    id: 'stn-en-iec-62305',
    designation: 'STN EN IEC 62305',
    title: 'Ochrana pred bleskom (časti 1 až 4; geometrická kontrola podľa časti 3)',
    year: '',
    validity: 'unverified',
    amendments: [],
    scope: 'Polomery valivej gule podľa tried LPS, veľkosti ôk mrežovej sústavy, vzdialenosti zvodov.',
    module: 'rsm',
    usesLpsClassTable: true,
    params: [],
    tables: [],
    note: 'Výpočtové parametre sú v tabuľke tried LPS (Normy → Valivá guľa).',
  },
  {
    id: 'stn-en-iec-61936-1',
    designation: 'STN EN IEC 61936-1',
    title: 'Silnoprúdové inštalácie na striedavé napätia prevyšujúce 1 kV a jednosmerné napätia prevyšujúce 1,5 kV. Časť 1: Striedavé napätie',
    year: '',
    validity: 'unverified',
    amendments: [],
    scope: 'Minimálne vzdušné vzdialenosti, ochranné a bezpečnostné vzdialenosti, výškové usporiadanie živých častí.',
    module: 'clearances',
    params: [],
    tables: [
      tbl(
        'minClearance',
        'Minimálne vzdušné vzdialenosti N',
        [
          { key: 'um', label: 'Um', unit: 'kV' },
          { key: 'liwl', label: 'Menovité atmosférické impulzné výdržné napätie', unit: 'kV' },
          { key: 'siwl', label: 'Menovité spínacie impulzné výdržné napätie', unit: 'kV' },
          { key: 'nPhaseEarth', label: 'N fáza – zem', unit: 'mm' },
          { key: 'nPhasePhase', label: 'N fáza – fáza', unit: 'mm' },
        ],
        'Hodnoty prevezmite z platného vydania normy podľa napäťovej hladiny a izolačnej hladiny zariadenia.',
      ),
      tbl(
        'safetyDistances',
        'Ochranné a bezpečnostné vzdialenosti',
        [
          { key: 'um', label: 'Um', unit: 'kV' },
          { key: 'barrierSolid', label: 'Ochranná prekážka – plná stena', unit: 'mm' },
          { key: 'barrierMesh', label: 'Ochranná prekážka – drôtená sieť', unit: 'mm' },
          { key: 'obstacle', label: 'Zábrana', unit: 'mm' },
          { key: 'minHeight', label: 'Najmenšia výška živých častí nad prístupnou plochou', unit: 'mm' },
          { key: 'fence', label: 'Vonkajšie oplotenie', unit: 'mm' },
          { key: 'transport', label: 'Hranica pre dopravu', unit: 'mm' },
        ],
        'Hodnoty alebo vzťahy (napr. N + prídavok) prevezmite z platného vydania normy.',
      ),
    ],
    note: 'Kontrola vzdialeností bude sprístupnená po doplnení a overení tabuliek.',
  },
  {
    id: 'stn-en-50522',
    designation: 'STN EN 50522',
    title: 'Uzemňovanie silnoprúdových inštalácií na striedavé napätie nad 1 kV',
    year: '',
    validity: 'unverified',
    amendments: [],
    scope: 'Prípustné dotykové napätia, posúdenie uzemňovacej sústavy (odpor, potenciál, krokové a dotykové napätie).',
    module: 'earthing',
    params: [],
    tables: [
      tbl(
        'touchVoltage',
        'Prípustné dotykové napätie v závislosti od trvania poruchy',
        [
          { key: 'tf', label: 'Trvanie poruchy tf', unit: 's' },
          { key: 'utp', label: 'Prípustné dotykové napätie UTp', unit: 'V' },
        ],
        'Body krivky prevezmite z platného vydania normy.',
      ),
    ],
    note: 'Modul uzemnenia bude sprístupnený po doplnení a overení podkladov.',
  },
];

export function cloneNorms(n: NormRecord[]): NormRecord[] {
  return JSON.parse(JSON.stringify(n));
}

/** Doplní chýbajúce predvolené záznamy (napr. pri načítaní staršieho projektu). */
export function mergeNorms(list: unknown): NormRecord[] {
  const out: NormRecord[] = Array.isArray(list) ? cloneNorms(list as NormRecord[]).filter((r) => r && typeof r.id === 'string') : [];
  for (const d of DEFAULT_NORMS) {
    const cur = out.find((r) => r.id === d.id);
    if (!cur) {
      out.push(cloneNorms([d])[0]);
      continue;
    }
    cur.amendments ??= [];
    cur.params ??= [];
    cur.tables ??= [];
    // doplniť chýbajúce tabuľky predvolenej štruktúry
    for (const t of d.tables) if (!cur.tables.some((x) => x.key === t.key)) cur.tables.push(cloneNorms([{ ...d, tables: [t] }])[0].tables[0]);
  }
  return out;
}

export function validateNorms(list: NormRecord[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const r of list) {
    if (!r.id) errs.push('Záznam normy bez identifikátora.');
    else if (ids.has(r.id)) errs.push(`Duplicitný identifikátor normy ${r.id}.`);
    ids.add(r.id);
    if (!r.designation?.trim()) errs.push(`Norma ${r.id}: chýba označenie.`);
    for (const t of r.tables ?? []) {
      for (const row of t.rows) for (const c of t.columns) {
        const v = row[c.key];
        if (v != null && !Number.isFinite(v)) errs.push(`${r.designation} – ${t.label}: neplatná hodnota.`);
      }
    }
  }
  return errs;
}

/** Nedostatky záznamu normy, ktoré bránia jej použitiu ako overeného podkladu. */
export function normIssues(r: NormRecord): string[] {
  const out: string[] = [];
  if (!r.year.trim()) out.push('nie je zadaný rok vydania');
  if (r.validity === 'unverified') out.push('platnosť vydania nie je overená');
  if (r.validity === 'withdrawn') out.push('vydanie je označené ako zrušené');
  for (const p of r.params) {
    if (p.value == null) out.push(`parameter „${p.label}“ nie je zadaný`);
    else if (!p.verified) out.push(`parameter „${p.label}“ nie je overený`);
  }
  for (const t of r.tables) {
    if (!t.rows.length) out.push(`tabuľka „${t.label}“ je prázdna`);
    else if (!t.verified) out.push(`tabuľka „${t.label}“ nie je overená`);
  }
  return out;
}

/** Je modul pripravený na vydanie záverov (všetky jeho normové podklady zadané a overené)? */
export function moduleReadiness(list: NormRecord[], module: NormModule): { ready: boolean; issues: string[] } {
  const recs = list.filter((r) => r.module === module);
  if (!recs.length) return { ready: false, issues: ['v databáze nie je žiadna norma pre tento modul'] };
  const issues = recs.flatMap((r) => normIssues(r).map((i) => `${r.designation}: ${i}`));
  return { ready: issues.length === 0, issues };
}

/** Textové označenie vydania vrátane zmien, napr. „STN EN IEC 61936-1:2022/A1:2024“. */
export function normEditionText(r: NormRecord): string {
  const base = r.year.trim() ? `${r.designation}:${r.year.trim()}` : `${r.designation} (vydanie nezadané)`;
  const am = r.amendments.filter((a) => a.designation.trim()).map((a) => `${a.designation.trim()}${a.year.trim() ? `:${a.year.trim()}` : ''}`);
  return am.length ? `${base}${am.join('')}` : base;
}

const LS_KEY = 'valiva-gula:norm-db';

export function loadNormDb(): NormRecord[] {
  try {
    const raw = globalThis.localStorage?.getItem(LS_KEY);
    if (raw) {
      const list = mergeNorms(JSON.parse(raw));
      if (validateNorms(list).length === 0) return list;
    }
  } catch {
    /* ignore */
  }
  return cloneNorms(DEFAULT_NORMS);
}

export function saveNormDb(list: NormRecord[]) {
  try {
    globalThis.localStorage?.setItem(LS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
