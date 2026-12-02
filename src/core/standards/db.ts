/**
 * Konfigurovateľná normová databáza.
 *
 * Hodnoty sú uložené ako dáta (nie natvrdo vo výpočte), aby sa pri novom vydaní normy dali
 * aktualizovať bez zásahu do výpočtového modulu. Každý výpočet si ukladá snímku použitých
 * parametrov (StandardParams) spolu s označením vydania.
 */
export type LpsClass = 'I' | 'II' | 'III' | 'IV';

export const LPS_CLASSES: LpsClass[] = ['I', 'II', 'III', 'IV'];

export interface ClassParams {
  /** Polomer valivej gule r [m]. */
  sphereRadius: number;
  /** Veľkosť oka mrežovej sústavy [m] – pre budúcu kontrolu mrežovou metódou. */
  meshSize: number;
  /** Typická vzdialenosť zvodov [m] – pre budúcu kontrolu rozstupu zvodov. */
  downConductorSpacing: number;
}

export interface StandardParams {
  /** Identifikátor normy. */
  id: string;
  /** Označenie vydania (dopĺňa používateľ podľa platného vydania). */
  edition: string;
  /** Popis/poznámka. */
  note: string;
  classes: Record<LpsClass, ClassParams>;
}

export const DEFAULT_STANDARD: StandardParams = {
  id: 'STN EN IEC 62305-3',
  edition: 'STN EN IEC 62305-3 – overte platné vydanie',
  note:
    'Polomery valivej gule podľa tried LPS I–IV. Veľkosti ôk a vzdialenosti zvodov sú uložené pre ' +
    'budúce rozšírenia (mrežová metóda, kontrola rozstupu zvodov).',
  classes: {
    I: { sphereRadius: 20, meshSize: 5, downConductorSpacing: 10 },
    II: { sphereRadius: 30, meshSize: 10, downConductorSpacing: 10 },
    III: { sphereRadius: 45, meshSize: 15, downConductorSpacing: 15 },
    IV: { sphereRadius: 60, meshSize: 20, downConductorSpacing: 20 },
  },
};

export function cloneStandard(s: StandardParams): StandardParams {
  return JSON.parse(JSON.stringify(s));
}

export function validateStandard(s: StandardParams): string[] {
  const errs: string[] = [];
  if (!s.id) errs.push('Chýba identifikátor normy.');
  for (const c of LPS_CLASSES) {
    const p = s.classes?.[c];
    if (!p) {
      errs.push(`Chýbajú parametre pre triedu LPS ${c}.`);
      continue;
    }
    if (!(p.sphereRadius > 0)) errs.push(`Neplatný polomer valivej gule pre triedu ${c}.`);
  }
  return errs;
}

const LS_KEY = 'valiva-gula:standard-db';

/** Načíta používateľskú normovú databázu (z prehliadača), inak predvolenú. */
export function loadStandardDb(): StandardParams {
  try {
    const raw = globalThis.localStorage?.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw) as StandardParams;
      if (validateStandard(s).length === 0) return s;
    }
  } catch {
    /* ignore */
  }
  return cloneStandard(DEFAULT_STANDARD);
}

export function saveStandardDb(s: StandardParams) {
  try {
    globalThis.localStorage?.setItem(LS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function sphereRadiusFor(standard: StandardParams, cls: LpsClass, override: number | null): number {
  if (override != null && override > 0) return override;
  return standard.classes[cls].sphereRadius;
}
