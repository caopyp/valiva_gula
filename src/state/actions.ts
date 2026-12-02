import { useStore, findItem } from './store';
import type { ObjectKind, SceneObject, LpsElement, Vec3, CustomObjectDef, SectionKind } from '../core/model/types';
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
  });
  st.select([]);
}

function cloneItem<T extends SceneObject | LpsElement>(x: T, d: Vec3): T {
  const c = structuredClone(x) as T;
  c.id = uid(x.id.split('-')[0]);
  if ('kind' in c && 'position' in c) c.position = add(c.position, d);
  else if (c.type === 'rod') c.base = add(c.base, d);
  else if (c.type === 'support') c.position = add(c.position, d);
  else if (c.type === 'conductor') c.points = c.points.map((p) => add(p, d));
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
