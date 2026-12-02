import { create } from 'zustand';
import type { Project, SceneObject, LpsElement, ConductorRole, Vec3, CustomObjectDef } from '../core/model/types';
import type { RsmProgress, RsmResult } from '../core/rsm/types';
import { createProject, uid } from '../core/model/factory';
import { loadStandardDb } from '../core/standards/db';
import { loadNormDb } from '../core/standards/norms';
import { storeProject, loadGlobalLibrary, saveGlobalLibrary } from '../core/io/project';
import { sphereRadiusFor } from '../core/standards/db';
import { geometryHash } from '../core/rsm/hash';
import { sampleProject, sampleSubstation } from './samples';

export type Tool = 'select' | 'rod' | 'conductor' | 'support' | 'mesh';
export type TransformMode = 'translate' | 'rotate' | 'scale';
export type RightTab = 'props' | 'sections' | 'results' | 'project';
export type DialogId = 'projects' | 'settings' | 'pdf' | 'section' | 'help' | 'mesh' | null;
export type ViewDir = 'iso' | 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right' | 'fit' | 'selection';

export interface ShowFlags {
  results: boolean;
  protectedPts: boolean;
  spheres: boolean;
  sectionPlanes: boolean;
  clip: boolean;
  grid: boolean;
  labels: boolean;
}

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  dirty: boolean;
  savedAt: string | null;
  selection: string[];
  /** Označený vrchol vedenia (úprava trasy). */
  vertexSel: { id: string; index: number } | null;
  tool: Tool;
  conductorRole: ConductorRole;
  /** Výška vodiča/tyče nad povrchom pri kreslení [m]. */
  drawOffset: number;
  rodHeight: number;
  draft: Vec3[];
  transformMode: TransformMode;
  snap: number;
  snapVertices: boolean;
  ortho: boolean;
  viewRequest: { dir: ViewDir; n: number } | null;
  focusRequest: { center: Vec3; radius: number; n: number } | null;
  show: ShowFlags;
  activeSectionId: string | null;
  sectionDialogId: string | null;
  /** Objekt, pre ktorý je otvorený dialóg mrežovej sústavy. */
  meshObjectId: string | null;
  /** Výsledok automatického návrhu stožiarov (na posúdenie). */
  proposal: import('../core/rsm/suggest').MastProposal | null;
  calc: { running: boolean; progress: RsmProgress | null; error: string | null };
  focusPlaceId: string | null;
  animation: { playing: boolean; speed: number };
  dialog: DialogId;
  rightTab: RightTab;
  toast: { text: string; kind: 'info' | 'error' | 'ok'; n: number } | null;
  cursor: Vec3 | null;
  globalLibrary: CustomObjectDef[];

  commit: (fn: (p: Project) => void, label?: string) => void;
  /** Priebežná zmena bez záznamu do histórie (ťahanie posuvníka); liveEnd ju zapíše ako jeden krok. */
  live: (fn: (p: Project) => void) => void;
  liveEnd: () => void;
  undo: () => void;
  redo: () => void;
  setProject: (p: Project, keepHistory?: boolean) => void;
  newProject: (sample?: boolean, mode?: import('../core/model/types').AppMode) => void;
  save: () => void;
  /** noGroup = neoznačovať celú skupinu (Alt + klik). */
  select: (ids: string[], additive?: boolean, noGroup?: boolean) => void;
  setTool: (t: Tool, role?: ConductorRole) => void;
  set: (partial: Partial<State>) => void;
  setShow: (k: keyof ShowFlags, v: boolean) => void;
  requestView: (dir: ViewDir) => void;
  focusOn: (center: Vec3, radius: number) => void;
  notify: (text: string, kind?: 'info' | 'error' | 'ok') => void;
  setResult: (r: RsmResult | null) => void;
  saveCustomToGlobal: (d: CustomObjectDef) => void;
  removeCustom: (id: string) => void;
}

const HISTORY = 80;
let liveBase: Project | null = null;

/** Kópia projektu na úpravu – výsledok výpočtu je nemenný a zdieľa sa referenciou. */
function draftOf(p: Project): Project {
  const { result, ...rest } = p;
  return { ...structuredClone(rest), result } as Project;
}

export const useStore = create<State>((set, get) => ({
  project: sampleProject(loadStandardDb(), loadNormDb()),
  past: [],
  future: [],
  dirty: false,
  savedAt: null,
  selection: [],
  vertexSel: null,
  tool: 'select',
  conductorRole: 'airTermination',
  drawOffset: 0.1,
  rodHeight: 2,
  draft: [],
  transformMode: 'translate',
  snap: 0.1,
  snapVertices: true,
  ortho: false,
  viewRequest: null,
  focusRequest: null,
  show: { results: true, protectedPts: true, spheres: true, sectionPlanes: true, clip: false, grid: true, labels: true },
  activeSectionId: null,
  sectionDialogId: null,
  meshObjectId: null,
  proposal: null,
  calc: { running: false, progress: null, error: null },
  focusPlaceId: null,
  animation: { playing: false, speed: 1 },
  dialog: null,
  rightTab: 'props',
  toast: null,
  cursor: null,
  globalLibrary: loadGlobalLibrary(),

  commit: (fn) => {
    const cur = get().project;
    const next = draftOf(cur);
    fn(next);
    next.modifiedAt = new Date().toISOString();
    set({ project: next, past: [...get().past.slice(-HISTORY + 1), cur], future: [], dirty: true });
  },
  live: (fn) => {
    if (!liveBase) liveBase = get().project;
    const next = draftOf(get().project);
    fn(next);
    set({ project: next, dirty: true });
  },
  liveEnd: () => {
    if (!liveBase) return;
    const base = liveBase;
    liveBase = null;
    set({ past: [...get().past.slice(-HISTORY + 1), base], future: [] });
  },
  undo: () => {
    const { past, project, future } = get();
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future].slice(0, HISTORY), dirty: true, selection: filterSel(get().selection, prev) });
  },
  redo: () => {
    const { past, project, future } = get();
    if (!future.length) return;
    const next = future[0];
    set({ project: next, future: future.slice(1), past: [...past, project].slice(-HISTORY), dirty: true, selection: filterSel(get().selection, next) });
  },
  setProject: (p, keepHistory) =>
    set({
      project: p,
      past: keepHistory ? [...get().past, get().project] : [],
      future: [],
      selection: [],
      dirty: false,
      draft: [],
      tool: 'select',
      focusPlaceId: null,
      proposal: null,
      activeSectionId: p.sections[0]?.id ?? null,
      viewRequest: { dir: 'iso', n: Date.now() },
    }),
  newProject: (sample, mode = 'buildings') => {
    const p = sample
      ? mode === 'substation'
        ? sampleSubstation(loadStandardDb(), loadNormDb())
        : sampleProject(loadStandardDb(), loadNormDb())
      : createProject(mode === 'substation' ? 'Nová elektrická stanica' : 'Nový projekt', loadStandardDb(), mode, loadNormDb());
    get().setProject(p);
  },
  save: () => {
    const r = storeProject(get().project);
    if (r.ok) {
      set({ dirty: false, savedAt: new Date().toISOString() });
      get().notify('Projekt bol uložený v prehliadači.', 'ok');
    } else get().notify(r.error ?? 'Uloženie zlyhalo.', 'error');
  },
  select: (ids0, additive, noGroup) => {
    const ids = noGroup ? ids0 : expandGroups(get().project, ids0);
    if (additive) {
      const cur = new Set(get().selection);
      for (const id of ids) {
        if (cur.has(id)) cur.delete(id);
        else cur.add(id);
      }
      set({ selection: [...cur], vertexSel: null });
    } else set({ selection: ids, vertexSel: get().vertexSel && ids.includes(get().vertexSel!.id) ? get().vertexSel : null });
    if (ids.length) set({ rightTab: 'props' });
  },
  setTool: (t, role) => set({ tool: t, draft: [], conductorRole: role ?? get().conductorRole, selection: t === 'select' ? get().selection : [] }),
  set: (partial) => set(partial as any),
  setShow: (k, v) => set({ show: { ...get().show, [k]: v } }),
  requestView: (dir) => set({ viewRequest: { dir, n: Date.now() + Math.random() } }),
  focusOn: (center, radius) => set({ focusRequest: { center, radius, n: Date.now() + Math.random() } }),
  notify: (text, kind = 'info') => set({ toast: { text, kind, n: Date.now() } }),
  setResult: (r) => {
    const cur = get().project;
    set({ project: { ...cur, result: r, modifiedAt: new Date().toISOString() }, dirty: true });
  },
  saveCustomToGlobal: (d) => {
    const lib = [...get().globalLibrary.filter((x) => x.id !== d.id), d];
    saveGlobalLibrary(lib);
    set({ globalLibrary: lib });
  },
  removeCustom: (id) => {
    const lib = get().globalLibrary.filter((x) => x.id !== id);
    saveGlobalLibrary(lib);
    set({ globalLibrary: lib });
    if (get().project.customLibrary.some((c) => c.id === id)) get().commit((p) => (p.customLibrary = p.customLibrary.filter((c) => c.id !== id)));
  },
}));

/** Výber vodiča zo skupiny (napr. mrežová sústava) označí celú skupinu. */
function expandGroups(p: Project, ids: string[]): string[] {
  const groups = new Set<string>();
  for (const id of ids) {
    const e = p.lps.find((x) => x.id === id);
    if (e && e.type === 'conductor' && e.group) groups.add(e.group);
  }
  if (!groups.size) return ids;
  const out = new Set(ids);
  for (const e of p.lps) if (e.type === 'conductor' && e.group && groups.has(e.group)) out.add(e.id);
  return [...out];
}

/** Ak je výber práve jedna skupina vodičov, vráti jej identifikátor. */
export function selectedGroup(p: Project, sel: string[]): string | null {
  if (sel.length < 1) return null;
  let g: string | null = null;
  for (const id of sel) {
    const e = p.lps.find((x) => x.id === id);
    if (!e || e.type !== 'conductor' || !e.group) return null;
    if (g && g !== e.group) return null;
    g = e.group;
  }
  return g;
}

function filterSel(sel: string[], p: Project) {
  const ids = new Set([...p.objects.map((o) => o.id), ...p.lps.map((e) => e.id)]);
  return sel.filter((s) => ids.has(s));
}

// ------------------------------------------------------------ pomocné selektory
export function findItem(p: Project, id: string): { obj?: SceneObject; el?: LpsElement } {
  const obj = p.objects.find((o) => o.id === id);
  if (obj) return { obj };
  const el = p.lps.find((e) => e.id === id);
  return { el };
}

export function layerVisible(p: Project, layerId: string) {
  return p.layers.find((l) => l.id === layerId)?.visible ?? true;
}
export function layerLocked(p: Project, layerId: string) {
  return p.layers.find((l) => l.id === layerId)?.locked ?? false;
}

export function currentRadius(p: Project) {
  return sphereRadiusFor(p.standard, p.calc.lpsClass, p.calc.radiusOverride);
}

/** Je výsledok výpočtu aktuálny voči modelu? */
export function resultIsCurrent(p: Project): boolean {
  if (!p.result) return false;
  return p.result.inputHash === geometryHash(p.objects, p.lps, p.calc, currentRadius(p), p.meshes, p.standard.classes[p.calc.lpsClass]?.meshSize);
}

export function newId(prefix: string) {
  return uid(prefix);
}

// automatické ukladanie (oneskorené)
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
useStore.subscribe((s, prev) => {
  if (s.project === prev.project || !s.dirty) return;
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    const r = storeProject(useStore.getState().project);
    if (r.ok) useStore.setState({ savedAt: new Date().toISOString(), dirty: false });
  }, 2500);
});
