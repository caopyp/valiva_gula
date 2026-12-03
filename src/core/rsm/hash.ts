import type { SceneObject, LpsElement, CalcSettings, MeshDef } from '../model/types';

/** FNV-1a 32-bit. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Odtlačok geometricky relevantných vstupov (bez názvov, vrstiev a farieb). */
export function geometryHash(objects: SceneObject[], lps: LpsElement[], calc: CalcSettings, radius: number, meshes?: MeshDef[], meshSize?: number): string {
  const o = objects.map((x) => [x.id, x.kind, x.position, x.rotation, x.width, x.length, x.height, x.params, x.protect, x.naturalAirTermination, x.parts ?? null, x.baseSize ?? null]);
  const l = lps.map((e) =>
    e.type === 'rod'
      ? [e.id, 'r', e.base, e.height, e.diameter, e.interceptor]
      : e.type === 'conductor'
        ? [e.id, 'c', e.role, e.points, e.diameter, e.interceptor]
        : [e.id, 's', e.position, e.height],
  );
  const m = meshes?.length ? meshes.map((x) => [x.id, x.objectId, x.faces, x.spacing]) : null;
  return fnv1a(JSON.stringify(m ? [o, l, calc, radius, m, meshSize ?? null] : [o, l, calc, radius]));
}
