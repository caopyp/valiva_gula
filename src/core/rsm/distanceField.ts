import type { BuiltScene } from '../geometry/scene';
import { partTriangles } from '../geometry/parts';
import type { Vec3 } from '../geometry/vec';

/**
 * Presné vzdialenostné pole scény: najmenšia euklidovská vzdialenosť bodu k povrchu všetkých
 * objektov (trojuholníky), k zachytávačom (kapsuly – valce s polguľovými koncami) a k terénu.
 * Akcelerované obalovou hierarchiou (BVH) s orezaním podľa aktuálne najlepšej vzdialenosti.
 */
export class DistanceField {
  /** Trojuholníky: 9 súradníc na trojuholník. */
  private tri: Float64Array;
  /** Kapsuly: ax, ay, az, bx, by, bz, r. */
  private cap: Float64Array;
  private nTri: number;
  private nCap: number;
  // uzly BVH
  private bmin: Float64Array;
  private bmax: Float64Array;
  private left: Int32Array;
  private right: Int32Array;
  private start: Int32Array;
  private count: Int32Array;
  private order: Int32Array;
  private nodeCount = 0;
  private stack = new Int32Array(256);
  readonly groundZ: number | null;
  /** Počet vyhodnotení vzdialenosti (štatistika). */
  queries = 0;

  /** Posun povrchu trojuholníka (zväčšenie zachytávačov o toleranciu). */
  private triOff: Float64Array;

  /**
   * @param interceptorInflate o koľko sa „nafúknu“ zachytávače (tyče, vedenia, náhodné
   * zachytávacie sústavy). Guľa, ktorá sa zachytávača dotýka v rámci tejto tolerancie, sa
   * považuje za zachytenú – body na hranici ochrany tak nie sú chybne označené ako nechránené.
   */
  constructor(scene: BuiltScene, groundZ: number | null = 0, opts: { includeCapsules?: boolean; interceptorInflate?: number } = {}) {
    this.groundZ = groundZ;
    const inflate = opts.interceptorInflate ?? 0;
    const tris: number[] = [];
    const offs: number[] = [];
    for (const sp of scene.parts) {
      for (const [a, b, c] of partTriangles(sp.part)) {
        tris.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        offs.push(sp.interceptor ? inflate : 0);
      }
    }
    this.tri = new Float64Array(tris);
    this.triOff = new Float64Array(offs);
    this.nTri = tris.length / 9;
    const caps: number[] = [];
    if (opts.includeCapsules !== false) {
      for (const c of scene.capsules) caps.push(c.a[0], c.a[1], c.a[2], c.b[0], c.b[1], c.b[2], c.r + (c.interceptor ? inflate : 0));
    }
    this.cap = new Float64Array(caps);
    this.nCap = caps.length / 7;
    const n = this.nTri + this.nCap;
    const maxNodes = Math.max(1, 2 * n);
    this.bmin = new Float64Array(maxNodes * 3);
    this.bmax = new Float64Array(maxNodes * 3);
    this.left = new Int32Array(maxNodes).fill(-1);
    this.right = new Int32Array(maxNodes).fill(-1);
    this.start = new Int32Array(maxNodes);
    this.count = new Int32Array(maxNodes);
    this.order = new Int32Array(n);
    for (let i = 0; i < n; i++) this.order[i] = i;
    // obaly a ťažiská primitív
    const pmin = new Float64Array(n * 3);
    const pmax = new Float64Array(n * 3);
    const cen = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        let lo = Infinity, hi = -Infinity;
        if (i < this.nTri) {
          for (let v = 0; v < 3; v++) {
            const x = this.tri[i * 9 + v * 3 + k];
            if (x < lo) lo = x;
            if (x > hi) hi = x;
          }
          lo -= this.triOff[i];
          hi += this.triOff[i];
        } else {
          const j = (i - this.nTri) * 7;
          const r = this.cap[j + 6];
          lo = Math.min(this.cap[j + k], this.cap[j + 3 + k]) - r;
          hi = Math.max(this.cap[j + k], this.cap[j + 3 + k]) + r;
        }
        pmin[i * 3 + k] = lo;
        pmax[i * 3 + k] = hi;
        cen[i * 3 + k] = (lo + hi) / 2;
      }
    }
    if (n > 0) this.build(0, n, pmin, pmax, cen);
  }

  private build(s: number, e: number, pmin: Float64Array, pmax: Float64Array, cen: Float64Array): number {
    const node = this.nodeCount++;
    const o = node * 3;
    for (let k = 0; k < 3; k++) {
      this.bmin[o + k] = Infinity;
      this.bmax[o + k] = -Infinity;
    }
    let cmin0 = Infinity, cmin1 = Infinity, cmin2 = Infinity, cmax0 = -Infinity, cmax1 = -Infinity, cmax2 = -Infinity;
    for (let i = s; i < e; i++) {
      const p = this.order[i];
      for (let k = 0; k < 3; k++) {
        if (pmin[p * 3 + k] < this.bmin[o + k]) this.bmin[o + k] = pmin[p * 3 + k];
        if (pmax[p * 3 + k] > this.bmax[o + k]) this.bmax[o + k] = pmax[p * 3 + k];
      }
      const c0 = cen[p * 3], c1 = cen[p * 3 + 1], c2 = cen[p * 3 + 2];
      if (c0 < cmin0) cmin0 = c0;
      if (c1 < cmin1) cmin1 = c1;
      if (c2 < cmin2) cmin2 = c2;
      if (c0 > cmax0) cmax0 = c0;
      if (c1 > cmax1) cmax1 = c1;
      if (c2 > cmax2) cmax2 = c2;
    }
    const cnt = e - s;
    if (cnt <= 4) {
      this.start[node] = s;
      this.count[node] = cnt;
      return node;
    }
    const ext = [cmax0 - cmin0, cmax1 - cmin1, cmax2 - cmin2];
    const axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
    const sub = Array.from(this.order.subarray(s, e));
    sub.sort((a, b) => cen[a * 3 + axis] - cen[b * 3 + axis]);
    for (let i = 0; i < sub.length; i++) this.order[s + i] = sub[i];
    const mid = s + (cnt >> 1);
    this.count[node] = 0;
    this.left[node] = this.build(s, mid, pmin, pmax, cen);
    this.right[node] = this.build(mid, e, pmin, pmax, cen);
    return node;
  }

  /** Vzdialenosť k scéne (orezaná hodnotou maxDist). Terén sa uvažuje ako rovina z = groundZ. */
  distance(x: number, y: number, z: number, maxDist = Infinity): number {
    this.queries++;
    let best = maxDist;
    if (this.groundZ != null) {
      const g = z - this.groundZ;
      if (g < best) best = g;
    }
    if (this.nodeCount === 0) return best;
    const st = this.stack;
    let sp = 0;
    st[sp++] = 0;
    while (sp > 0) {
      const node = st[--sp];
      const o = node * 3;
      // vzdialenosť bodu od obalu
      let dx = 0, dy = 0, dz = 0;
      if (x < this.bmin[o]) dx = this.bmin[o] - x;
      else if (x > this.bmax[o]) dx = x - this.bmax[o];
      if (y < this.bmin[o + 1]) dy = this.bmin[o + 1] - y;
      else if (y > this.bmax[o + 1]) dy = y - this.bmax[o + 1];
      if (z < this.bmin[o + 2]) dz = this.bmin[o + 2] - z;
      else if (z > this.bmax[o + 2]) dz = z - this.bmax[o + 2];
      const bd2 = dx * dx + dy * dy + dz * dz;
      if (best > 0 && bd2 >= best * best) continue;
      if (best <= 0 && bd2 > 0) continue;
      if (this.left[node] < 0) {
        const s = this.start[node], e = s + this.count[node];
        for (let i = s; i < e; i++) {
          const p = this.order[i];
          let d: number;
          if (p < this.nTri) d = Math.sqrt(pointTriDist2(this.tri, p * 9, x, y, z)) - this.triOff[p];
          else d = pointCapsuleDist(this.cap, (p - this.nTri) * 7, x, y, z);
          if (d < best) best = d;
        }
      } else {
        if (sp + 2 >= st.length) {
          const ns = new Int32Array(st.length * 2);
          ns.set(st);
          this.stack = ns;
          return this.distance(x, y, z, maxDist);
        }
        st[sp++] = this.left[node];
        st[sp++] = this.right[node];
      }
    }
    return best;
  }

  distanceV(p: Vec3, maxDist = Infinity) {
    return this.distance(p[0], p[1], p[2], maxDist);
  }
}

/** Štvorec vzdialenosti bodu od trojuholníka (Ericson, Real-Time Collision Detection). */
export function pointTriDist2(t: Float64Array, o: number, px: number, py: number, pz: number): number {
  const ax = t[o], ay = t[o + 1], az = t[o + 2];
  const bx = t[o + 3], by = t[o + 4], bz = t[o + 5];
  const cx = t[o + 6], cy = t[o + 7], cz = t[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let qx: number, qy: number, qz: number;
  if (d1 <= 0 && d2 <= 0) {
    qx = ax; qy = ay; qz = az;
  } else {
    const bpx = px - bx, bpy = py - by, bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      qx = bx; qy = by; qz = bz;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        qx = ax + v * abx; qy = ay + v * aby; qz = az + v * abz;
      } else {
        const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
        const d5 = abx * cpx + aby * cpy + abz * cpz;
        const d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) {
          qx = cx; qy = cy; qz = cz;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            qx = ax + w * acx; qy = ay + w * acy; qz = az + w * acz;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              qx = bx + w * (cx - bx); qy = by + w * (cy - by); qz = bz + w * (cz - bz);
            } else {
              const denom = 1 / (va + vb + vc);
              const v = vb * denom, w = vc * denom;
              qx = ax + abx * v + acx * w;
              qy = ay + aby * v + acy * w;
              qz = az + abz * v + acz * w;
            }
          }
        }
      }
    }
  }
  const ex = px - qx, ey = py - qy, ez = pz - qz;
  return ex * ex + ey * ey + ez * ez;
}

export function pointCapsuleDist(c: Float64Array, o: number, px: number, py: number, pz: number): number {
  const ax = c[o], ay = c[o + 1], az = c[o + 2];
  const dx = c[o + 3] - ax, dy = c[o + 4] - ay, dz = c[o + 5] - az;
  const l2 = dx * dx + dy * dy + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + t * dx - px, qy = ay + t * dy - py, qz = az + t * dz - pz;
  return Math.sqrt(qx * qx + qy * qy + qz * qz) - c[o + 6];
}
