import { useStore, findItem } from './store';
import type { ObjectKind, SceneObject, LpsElement, Vec3, CustomObjectDef, SectionKind, MeshDef, Project, LpsClass } from '../core/model/types';
import { meshConductors, newMeshDef, faceAt } from '../core/lps/mesh';
import { newObject, uid, newSection, newRod, newConductor } from '../core/model/factory';
import { KIND_MAP } from '../core/model/catalog';
import { objectAabb } from '../core/geometry/objects';
import { projectBounds } from '../ui/viewport/api';

const ROOF_LIKE = new Set<ObjectKind>(['flatRoof', 'gableRoof', 'shedRoof', 'hipRoof', 'parapet']);

/** Kam vložiť nový objekt: na vrch označeného objektu (pre strešné prvky), inak do počiatku. */
function insertionBase(kind: ObjectKind): { pos: Vec3; footprint?: [number, number]; rotZ: number } {
  const st = useStore.getState();
  const sel = st.selection.map((id) => st.project.objects.find((o) => o.id === id)).filter(Boolean) as SceneObject[];
  const def = KIND_MAP[kind];
  if (sel.length === 1 && (def?.onRoof || kind === 'custom')) {
    const o = sel[0];
    const b = objectAabb(o);
    const fp: [number, number] | undefined = ROOF_LIKE.has(kind) && ['building', 'box', 'rooftopStructure'].includes(o.kind) ? [o.width, o.length] : undefined;
    return { pos: [ROOF_LIKE.has(kind) ? o.position[0] : (b.min[0] + b.max[0]) / 2, ROOF_LIKE.has(kind) ? o.position[1] : (b.min[1] + b.max[1]) / 2, r3(b.max[2])], footprint: fp, rotZ: ROOF_LIKE.has(kind) ? o.rotation[2] : 0 };
  }
  if (st.project.objects.length && kind === 'building') {
    // novú budovu umiestnime vedľa existujúcich
    const { max } = projectBounds(st.project);
    return { pos: [r3(max[0] + 5 + (def?.defaults.width ?? 10) / 2), 0, 0], rotZ: 0 };
  }
  return { pos: [0, 0, 0], rotZ: 0 };
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function insertObject(kind: ObjectKind) {
  const st = useStore.getState();
  const { pos, footprint, rotZ } = insertionBase(kind);
  const o = newObject(kind, pos, { rotation: [0, 0, rotZ] });
  if (footprint) {
    o.width = footprint[0];
    o.length = footprint[1];
  }
  const n = st.project.objects.filter((x) => x.kind === kind).length;
  if (n) o.name = `${o.name} ${n + 1}`;
  st.commit((p) => p.objects.push(o));
  st.select([o.id]);
}

export type PresetId = 'gable' | 'flatParapet' | 'hip' | 'shed';

export const PRESETS: { id: PresetId; label: string }[] = [
  { id: 'flatParapet', label: 'Budova s plochou strechou a atikou' },
  { id: 'gable', label: 'Budova so sedlovou strechou' },
  { id: 'hip', label: 'Budova s valbovou strechou' },
  { id: 'shed', label: 'Budova s pultovou strechou' },
];

export function insertPreset(id: PresetId) {
  const st = useStore.getState();
  const { pos } = insertionBase('building');
  const objs: SceneObject[] = [];
  if (id === 'flatParapet') {
    objs.push(newObject('building', pos, { width: 20, length: 15, height: 8 }));
    objs.push(newObject('parapet', [pos[0], pos[1], 8], { width: 20, length: 15, height: 0.6 }));
  } else if (id === 'gable') {
    objs.push(newObject('building', pos, { width: 10, length: 16, height: 6 }));
    objs.push(newObject('gableRoof', [pos[0], pos[1], 6], { width: 10, length: 16, height: 4 }));
  } else if (id === 'hip') {
    objs.push(newObject('building', pos, { width: 10, length: 16, height: 6 }));
    objs.push(newObject('hipRoof', [pos[0], pos[1], 6], { width: 10, length: 16, height: 4, params: { ridgeLength: 6 } }));
  } else {
    objs.push(newObject('building', pos, { width: 12, length: 10, height: 6 }));
    objs.push(newObject('shedRoof', [pos[0], pos[1], 6], { width: 12, length: 10, height: 2, params: { lowHeight: 0.3 } }));
  }
  st.commit((p) => p.objects.push(...objs));
  st.select(objs.map((o) => o.id));
}

export function deleteSelection() {
  const st = useStore.getState();
  if (st.vertexSel) {
    const { id, index } = st.vertexSel;
    const c = st.project.lps.find((e) => e.id === id);
    if (c && c.type === 'conductor' && c.points.length > 2) {
      st.commit((p) => {
        const x = p.lps.find((e) => e.id === id);
        if (x && x.type === 'conductor') x.points.splice(index, 1);
      });
      useStore.setState({ vertexSel: null });
      return;
    }
  }
  const ids = new Set(st.selection);
  if (!ids.size) return;
  st.commit((p) => {
    p.objects = p.objects.filter((o) => !ids.has(o.id));
    p.lps = p.lps.filter((e) => !ids.has(e.id));
    pruneMeshes(p);
  });
  st.select([]);
}

/** Odstráni definície mrežových sústav, ktoré už nemajú žiadny vodič. */
function pruneMeshes(p: Project) {
  const used = new Set(p.lps.map((e) => (e.type === 'conductor' ? e.group : undefined)).filter(Boolean));
  p.meshes = p.meshes.filter((m) => used.has(m.id));
}

// ------------------------------------------------------------------ mrežová sústava
/** Veľkosť oka pre triedu LPS z normovej databázy projektu. */
export function meshSizeFor(p: Project, cls: LpsClass): number {
  return p.standard.classes[cls]?.meshSize ?? 10;
}

/** Vytvorí alebo prepočíta mrežovú sústavu podľa definície (nahradí vodiče skupiny). */
export function applyMesh(def: MeshDef): boolean {
  const st = useStore.getState();
  const o = st.project.objects.find((x) => x.id === def.objectId);
  if (!o) {
    st.notify('Objekt mrežovej sústavy už neexistuje.', 'error');
    return false;
  }
  if (!def.faces.length) {
    removeMesh(def.id);
    return true;
  }
  const conds = meshConductors(o, def, st.project.calc.groundLevel);
  st.commit((p) => {
    p.lps = p.lps.filter((e) => !(e.type === 'conductor' && e.group === def.id));
    p.lps.push(...conds);
    const i = p.meshes.findIndex((m) => m.id === def.id);
    if (i >= 0) p.meshes[i] = structuredClone(def);
    else p.meshes.push(structuredClone(def));
  });
  return true;
}

export function removeMesh(id: string) {
  const st = useStore.getState();
  st.commit((p) => {
    p.lps = p.lps.filter((e) => !(e.type === 'conductor' && e.group === id));
    p.meshes = p.meshes.filter((m) => m.id !== id);
  });
  st.select([]);
}

/** Nástroj „Mreža na plochu“: klik na plochu objektu ju pridá do mreže (opakovaný klik ju odoberie). */
export function toggleMeshFaceAt(objectId: string, point: Vec3, localNormal: Vec3) {
  const st = useStore.getState();
  const o = st.project.objects.find((x) => x.id === objectId);
  if (!o) return;
  const face = faceAt(o, point, localNormal);
  if (!face) {
    st.notify('Na túto plochu nemožno umiestniť mrežu (spodná alebo vnútorná plocha).', 'error');
    return;
  }
  const cur = st.project.meshes.find((m) => m.objectId === o.id);
  const cls = st.project.calc.lpsClass;
  const def: MeshDef = cur ? structuredClone(cur) : newMeshDef(o, [], meshSizeFor(st.project, cls), st.drawOffset, cls);
  const had = def.faces.includes(face.key);
  def.faces = had ? def.faces.filter((k) => k !== face.key) : [...def.faces, face.key];
  if (applyMesh(def)) st.notify(had ? `Mreža odobratá: ${face.label}.` : `Mreža pridaná: ${face.label} (oko ${def.spacing} m).`, 'ok');
}

export function openMeshDialog(objectId?: string) {
  const st = useStore.getState();
  const id = objectId ?? st.selection.find((x) => st.project.objects.some((o) => o.id === x));
  if (!id) {
    st.notify('Označte objekt (budovu, strechu, stenu…), na ktorý sa má umiestniť mrežová sústava.', 'error');
    return;
  }
  useStore.setState({ meshObjectId: id, dialog: 'mesh' });
}

function cloneItem<T extends SceneObject | LpsElement>(x: T, d: Vec3): T {
  const c = structuredClone(x) as T;
  c.id = uid(x.id.split('-')[0]);
  if ('kind' in c && 'position' in c) c.position = add(c.position, d);
  else if (c.type === 'rod') c.base = add(c.base, d);
  else if (c.type === 'support') c.position = add(c.position, d);
  else if (c.type === 'conductor') {
    c.points = c.points.map((p) => add(p, d));
    delete c.group; // kópia už nie je súčasťou pôvodnej mrežovej sústavy
  }
  return c;
}
const add = (a: Vec3, b: Vec3): Vec3 => [r3(a[0] + b[0]), r3(a[1] + b[1]), r3(a[2] + b[2])];

/** Kopírovanie označených prvkov (aj viacnásobné – pole kópií). */
export function duplicateSelection(offset: Vec3 = [1, 1, 0], count = 1) {
  const st = useStore.getState();
  const items = st.selection.map((id) => findItem(st.project, id)).filter((x) => x.obj || x.el);
  if (!items.length) return;
  const newIds: string[] = [];
  st.commit((p) => {
    for (let k = 1; k <= count; k++) {
      const d: Vec3 = [offset[0] * k, offset[1] * k, offset[2] * k];
      for (const it of items) {
        if (it.obj) {
          const c = cloneItem(it.obj, d);
          c.name = `${it.obj.name} (${k})`;
          p.objects.push(c);
          newIds.push(c.id);
        } else if (it.el) {
          const c = cloneItem(it.el, d);
          p.lps.push(c);
          newIds.push(c.id);
        }
      }
    }
  });
  st.select(newIds);
}

/** Uloží označené objekty ako vlastný objekt do knižnice. */
export function saveSelectionAsCustom(name: string, category = 'vlastne'): CustomObjectDef | null {
  const st = useStore.getState();
  const objs = st.selection.map((id) => st.project.objects.find((o) => o.id === id)).filter(Boolean) as SceneObject[];
  const flat = objs.filter((o) => o.kind !== 'custom');
  if (!flat.length) {
    st.notify('Označte aspoň jeden (nie vlastný) objekt.', 'error');
    return null;
  }
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const o of flat) {
    const b = objectAabb(o);
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], b.min[k]);
      max[k] = Math.max(max[k], b.max[k]);
    }
  }
  const base: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];
  const def: CustomObjectDef = {
    id: uid('cust'),
    name,
    category,
    baseSize: [r3(max[0] - min[0]), r3(max[1] - min[1]), r3(max[2] - min[2])],
    parts: flat.map((o) => ({
      kind: o.kind as Exclude<ObjectKind, 'custom'>,
      position: [r3(o.position[0] - base[0]), r3(o.position[1] - base[1]), r3(o.position[2] - base[2])],
      rotation: [...o.rotation] as Vec3,
      width: o.width,
      length: o.length,
      height: o.height,
      params: { ...o.params },
    })),
  };
  st.commit((p) => p.customLibrary.push(def));
  st.saveCustomToGlobal(def);
  st.notify(`Vlastný objekt „${name}“ bol uložený do knižnice.`, 'ok');
  return def;
}

export function insertCustom(def: CustomObjectDef) {
  const st = useStore.getState();
  const { pos } = insertionBase('custom');
  const o = newObject('custom', pos, {
    name: def.name,
    layerId: 'vlastne',
    width: def.baseSize[0],
    length: def.baseSize[1],
    height: def.baseSize[2],
    parts: structuredClone(def.parts),
    baseSize: [...def.baseSize] as Vec3,
    material: '',
    color: '#a9b4bf',
  });
  st.commit((p) => {
    p.objects.push(o);
    if (!p.customLibrary.some((c) => c.id === def.id)) p.customLibrary.push(structuredClone(def));
  });
  st.select([o.id]);
}

export function addSection(kind: SectionKind) {
  const st = useStore.getState();
  const { min, max } = projectBounds(st.project);
  const c: Vec3 = [r3((min[0] + max[0]) / 2), r3((min[1] + max[1]) / 2), r3(kind === 'z' ? (min[2] + max[2]) / 2 : 0)];
  const s = newSection(kind, c, st.project.sections);
  st.commit((p) => p.sections.push(s));
  useStore.setState({ activeSectionId: s.id, rightTab: 'sections' });
}

/** Vloží zachytávaciu tyč číselne (na stred označeného objektu alebo do počiatku). */
export function insertRodNumeric() {
  const st = useStore.getState();
  const sel = st.selection.map((id) => st.project.objects.find((o) => o.id === id)).filter(Boolean) as SceneObject[];
  let base: Vec3 = [0, 0, 0];
  if (sel.length === 1) {
    const b = objectAabb(sel[0]);
    base = [r3((b.min[0] + b.max[0]) / 2), r3((b.min[1] + b.max[1]) / 2), r3(b.max[2])];
  }
  const n = st.project.lps.filter((x) => x.type === 'rod').length + 1;
  const rod = newRod(base, st.rodHeight, `T${n}`);
  st.commit((p) => p.lps.push(rod));
  st.select([rod.id]);
}

/** Obvodové vedenie po hornom obvode označeného objektu (napr. na atike). */
export function perimeterConductor() {
  const st = useStore.getState();
  const sel = st.selection.map((id) => st.project.objects.find((o) => o.id === id)).filter(Boolean) as SceneObject[];
  if (sel.length !== 1) {
    st.notify('Označte jeden objekt (budovu alebo atiku).', 'error');
    return;
  }
  const o = sel[0];
  const z = r3(o.position[2] + o.height + st.drawOffset);
  const a = (o.rotation[2] * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const w = o.width / 2, l = o.length / 2;
  const corners: Vec3[] = [[-w, -l, 0], [w, -l, 0], [w, l, 0], [-w, l, 0], [-w, -l, 0]].map(([x, y]) => [
    r3(o.position[0] + x * c - y * s),
    r3(o.position[1] + x * s + y * c),
    z,
  ]);
  const cond = newConductor('airTermination', corners, `Obvodové vedenie – ${o.name}`);
  st.commit((p) => p.lps.push(cond));
  st.select([cond.id]);
}

// ------------------------------------------------------------------ elektrická stanica
/** Bod uchytenia lana na objekte / tyči (stred hornej hrany). */
function topPoint(p: Project, id: string): Vec3 | null {
  const o = p.objects.find((x) => x.id === id);
  if (o) {
    const b = objectAabb(o);
    return [r3((b.min[0] + b.max[0]) / 2), r3((b.min[1] + b.max[1]) / 2), r3(b.max[2])];
  }
  const e = p.lps.find((x) => x.id === id);
  if (e?.type === 'rod') return [e.base[0], e.base[1], r3(e.base[2] + e.height)];
  return null;
}

/**
 * Zachytávacie lano medzi označenými stožiarmi/portálmi/tyčami (v poradí označenia).
 * Priehyb sa modeluje parabolou s najnižším bodom v strede poľa.
 */
export function shieldWireBetweenSelected(sag: number) {
  const st = useStore.getState();
  const pts = st.selection.map((id) => topPoint(st.project, id)).filter(Boolean) as Vec3[];
  if (pts.length < 2) {
    st.notify('Označte postupne aspoň dva stožiare, portály alebo tyče (Shift + klik).', 'error');
    return;
  }
  const line: Vec3[] = [pts[0]];
  const N = sag > 1e-6 ? 10 : 1;
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1];
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      line.push([r3(a[0] + (b[0] - a[0]) * t), r3(a[1] + (b[1] - a[1]) * t), r3(a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t))]);
    }
  }
  const n = st.project.lps.filter((e) => e.type === 'conductor' && e.role === 'shieldWire').length + 1;
  const c = newConductor('shieldWire', line, `Zachytávacie lano L${n}`);
  st.commit((p) => p.lps.push(c));
  st.select([c.id]);
  st.notify(`Vytvorené ${c.name} (${pts.length - 1} polí, priehyb ${sag} m).`, 'ok');
}

export type BayPresetId = 'bay110' | 'bay22';

export const BAY_PRESETS: { id: BayPresetId; label: string }[] = [
  { id: 'bay110', label: 'Rozvodné pole 110 kV (ilustračné rozmery)' },
  { id: 'bay22', label: 'Rozvodné pole 22 kV vonkajšie (ilustračné rozmery)' },
];

/** Vloží zostavu rozvodného poľa (prístroje v osi Y). Rozmery sú ilustračné, nie typové. */
export function insertBay(id: BayPresetId) {
  const st = useStore.getState();
  const { max } = projectBounds(st.project);
  const x0 = st.project.objects.length ? r3(max[0] + 8) : 0;
  const k = id === 'bay110' ? 1 : 0.45;
  const sp = id === 'bay110' ? 2 : 0.8;
  const sup = id === 'bay110' ? 2.5 : 2.2;
  const name = id === 'bay110' ? '110 kV' : '22 kV';
  const ph = { phases: 3, phaseSpacing: sp, supportHeight: sup };
  const objs: SceneObject[] = [
    newObject('portal', [x0, 10 * k, 0], { name: `Portál ${name}`, width: Math.max(4, 10 * k), height: id === 'bay110' ? 12 : 7 }),
    newObject('disconnector', [x0, 6 * k, 0], { name: `Odpojovač ${name}`, height: sup + (id === 'bay110' ? 2 : 1), params: { ...ph, poleDistance: 2 * k } }),
    newObject('circuitBreaker', [x0, 1.5 * k, 0], { name: `Vypínač ${name}`, height: sup + (id === 'bay110' ? 4 : 1.6), params: { ...ph, headLength: 1.4 * k } }),
    newObject('currentTransformer', [x0, -2.5 * k, 0], { name: `PTP ${name}`, height: sup + (id === 'bay110' ? 4 : 1.2), params: { ...ph, insulatorDiameter: 0.35 * k, headHeight: 0.9 * k } }),
    newObject('surgeArrester', [x0, -6 * k, 0], { name: `Zvodiče ${name}`, height: sup + (id === 'bay110' ? 2.5 : 0.8), params: { ...ph, insulatorDiameter: 0.3 * k } }),
  ];
  st.commit((p) => p.objects.push(...objs));
  st.select(objs.map((o) => o.id));
  st.notify('Vložené rozvodné pole – rozmery sú ilustračné, upravte ich podľa projektu a dodávateľa.', 'info');
}

/** Rez cez označený objekt (v smere X aj Y alebo zvolenom). */
export function sectionThroughSelected(kind: 'x' | 'y') {
  const st = useStore.getState();
  const o = st.selection.map((id) => st.project.objects.find((x) => x.id === id)).find(Boolean);
  if (!o) {
    st.notify('Označte objekt (transformátor, pole, portál, stožiar…), cez ktorý má rez prechádzať.', 'error');
    return;
  }
  const b = objectAabb(o);
  const c: Vec3 = [r3((b.min[0] + b.max[0]) / 2), r3((b.min[1] + b.max[1]) / 2), 0];
  const s = newSection(kind, c, st.project.sections);
  s.name = `cez ${o.name}`;
  s.viewDepth = Math.max(10, r3(Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) + 10));
  st.commit((p) => p.sections.push(s));
  useStore.setState({ activeSectionId: s.id, rightTab: 'sections' });
}

/** Vloží navrhnuté stožiare do modelu – do vrstvy „Návrh na posúdenie“. */
export function insertProposedMasts() {
  const st = useStore.getState();
  const pr = st.proposal;
  if (!pr || !pr.masts.length) return;
  const existing = st.project.objects.filter((o) => o.layerId === 'navrh').length;
  const objs = pr.masts.map((m, i) =>
    newObject('freestandingMast', m.base, {
      name: `NS${existing + i + 1} – návrh na posúdenie`,
      height: m.height,
      layerId: 'navrh',
    }),
  );
  st.commit((p) => p.objects.push(...objs));
  st.select(objs.map((o) => o.id));
  useStore.setState({ proposal: null });
  st.notify(`Vložených ${objs.length} navrhnutých stožiarov (vrstva „Návrh na posúdenie“). Posúďte ich a spustite výpočet znova.`, 'ok');
}
