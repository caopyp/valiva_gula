import type { Project } from '../model/types';
import { PROJECT_SCHEMA, PROJECT_VERSION } from '../model/types';
import { createProject, defaultCalc, defaultLayers, defaultSubstation, uid } from '../model/factory';
import { validateStandard, DEFAULT_STANDARD, cloneStandard } from '../standards/db';
import { mergeNorms } from '../standards/norms';

export function serializeProject(p: Project): string {
  return JSON.stringify({ ...p, modifiedAt: new Date().toISOString() });
}

/** Načítanie projektu so základnou validáciou a doplnením chýbajúcich polí. */
export function parseProject(text: string): Project {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Súbor nie je platný JSON.');
  }
  if (!raw || raw.schema !== PROJECT_SCHEMA) throw new Error('Súbor nie je projekt aplikácie Valivá guľa.');
  if (typeof raw.version !== 'number' || raw.version > PROJECT_VERSION)
    throw new Error(`Nepodporovaná verzia projektu (${raw.version}).`);
  const base = createProject(raw.name ?? 'Projekt');
  const p: Project = {
    ...base,
    ...raw,
    info: { ...base.info, ...(raw.info ?? {}) },
    calc: { ...defaultCalc(), ...(raw.calc ?? {}) },
    pdf: { ...base.pdf, ...(raw.pdf ?? {}), include: { ...base.pdf.include, ...(raw.pdf?.include ?? {}) } },
    layers: Array.isArray(raw.layers) && raw.layers.length ? raw.layers : defaultLayers(),
    objects: Array.isArray(raw.objects) ? raw.objects : [],
    lps: Array.isArray(raw.lps) ? raw.lps : [],
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    customLibrary: Array.isArray(raw.customLibrary) ? raw.customLibrary : [],
    result: raw.result ?? null,
    mode: raw.mode === 'substation' ? 'substation' : 'buildings',
    substation: { ...defaultSubstation(), ...(raw.substation ?? {}) },
    meshes: Array.isArray(raw.meshes) ? raw.meshes : [],
    norms: mergeNorms(raw.norms),
  };
  if (!p.standard || validateStandard(p.standard).length) p.standard = cloneStandard(DEFAULT_STANDARD);
  // zaistiť existenciu vrstiev použitých objektmi (a nových systémových vrstiev)
  for (const l of defaultLayers()) if (!p.layers.some((x) => x.id === l.id)) p.layers.push(l);
  const ids = new Set(p.layers.map((l) => l.id));
  for (const o of [...p.objects, ...p.lps]) {
    if (!ids.has(o.layerId)) {
      p.layers.push({ id: o.layerId, name: o.layerId, visible: true, locked: false, color: '#999999' });
      ids.add(o.layerId);
    }
  }
  p.version = PROJECT_VERSION;
  return p;
}

/** Kópia projektu s novými identifikátormi projektu. */
export function duplicateProject(p: Project, name?: string): Project {
  const c: Project = JSON.parse(JSON.stringify(p));
  c.id = uid('prj');
  c.name = name ?? `${p.name} – kópia`;
  c.createdAt = new Date().toISOString();
  c.modifiedAt = c.createdAt;
  return c;
}

// ---------------- úložisko v prehliadači
const INDEX_KEY = 'valiva-gula:index';
const PRJ_KEY = (id: string) => `valiva-gula:project:${id}`;
const LIB_KEY = 'valiva-gula:custom-library';

export interface StoredProjectInfo {
  id: string;
  name: string;
  modifiedAt: string;
}

function ls(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function listStoredProjects(): StoredProjectInfo[] {
  try {
    return JSON.parse(ls()?.getItem(INDEX_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function storeProject(p: Project): { ok: boolean; error?: string } {
  const s = ls();
  if (!s) return { ok: false, error: 'Úložisko prehliadača nie je dostupné.' };
  try {
    s.setItem(PRJ_KEY(p.id), serializeProject(p));
    const idx = listStoredProjects().filter((x) => x.id !== p.id);
    idx.unshift({ id: p.id, name: p.name, modifiedAt: new Date().toISOString() });
    s.setItem(INDEX_KEY, JSON.stringify(idx));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'Projekt sa nepodarilo uložiť do prehliadača (možno je plné úložisko). Použite Export do súboru.' };
  }
}

export function loadStoredProject(id: string): Project | null {
  const t = ls()?.getItem(PRJ_KEY(id));
  return t ? parseProject(t) : null;
}

export function deleteStoredProject(id: string) {
  const s = ls();
  if (!s) return;
  s.removeItem(PRJ_KEY(id));
  s.setItem(INDEX_KEY, JSON.stringify(listStoredProjects().filter((x) => x.id !== id)));
}

export function loadGlobalLibrary(): Project['customLibrary'] {
  try {
    return JSON.parse(ls()?.getItem(LIB_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function saveGlobalLibrary(lib: Project['customLibrary']) {
  try {
    ls()?.setItem(LIB_KEY, JSON.stringify(lib));
  } catch {
    /* ignore */
  }
}

export function downloadText(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

export function safeFileName(s: string) {
  return (s || 'projekt').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
}
