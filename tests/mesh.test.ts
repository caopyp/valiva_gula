import { describe, it, expect } from 'vitest';
import { newObject, run, points } from './helpers';
import { meshableFaces, meshPolylines, meshConductors, newMeshDef } from '../src/core/lps/mesh';
import { STATUS_PROTECTED, STATUS_UNPROTECTED } from '../src/core/rsm/types';
import type { Vec3 } from '../src/core/model/types';

const segs = (lines: Vec3[][]) => lines.flatMap((l) => l.slice(1).map((b, i) => [l[i], b] as [Vec3, Vec3]));
const segLen = ([a, b]: [Vec3, Vec3]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

describe('mrežová sústava na strechu a steny', () => {
  it('kváder: 5 plôch (vrch + 4 steny), spodná plocha sa neponúka', () => {
    const b = newObject('building', [0, 0, 0], { width: 20, length: 10, height: 8 });
    const f = meshableFaces(b);
    expect(f.filter((x) => x.group === 'roof')).toHaveLength(1);
    expect(f.filter((x) => x.group === 'wall').map((x) => x.label).sort()).toEqual(['Stena +X', 'Stena +Y', 'Stena −X', 'Stena −Y']);
  });

  it('steny: oko neprekročí zadanú veľkosť, vodiče sú odsadené od steny, hrany nie sú zdvojené', () => {
    const b = newObject('building', [0, 0, 0], { width: 20, length: 10, height: 8, rotation: [0, 0, 30] });
    const faces = meshableFaces(b);
    const keys = faces.map((f) => f.key);
    const a = 5, off = 0.1;
    const lines = meshPolylines(b, keys, a, off, 0);
    const S = segs(lines);
    // každá úsečka leží vo vzdialenosti `off` od svojej plochy (alebo na hrane od oboch plôch)
    for (const [p, q] of S) {
      const m: Vec3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      const d = Math.min(...faces.map((f) => Math.abs((m[0] - f.poly[0][0]) * f.n[0] + (m[1] - f.poly[0][1]) * f.n[1] + (m[2] - f.poly[0][2]) * f.n[2] - off)));
      expect(d).toBeLessThan(2e-3);
    }
    // na stene +X (10 × 8 m) pri oku 5 m: zvislé vodiče v rozostupe ≤ 5 m a vodorovné v ≤ 5 m
    const wx = faces.find((f) => f.label === 'Stena +X')!;
    const onWall = S.filter(([p, q]) => Math.abs((p[0] - wx.poly[0][0]) * wx.n[0] + (p[1] - wx.poly[0][1]) * wx.n[1] - off) < 1e-3 && Math.abs((q[0] - wx.poly[0][0]) * wx.n[0] + (q[1] - wx.poly[0][1]) * wx.n[1] - off) < 1e-3);
    const vertical = onWall.filter(([p, q]) => Math.abs(p[2] - q[2]) > 1);
    const horizontal = onWall.filter(([p, q]) => Math.abs(p[2] - q[2]) < 1e-6);
    expect(vertical.length).toBeGreaterThanOrEqual(1); // vnútorný zvislý vodič (10 m / 5 m)
    expect(horizontal.length).toBeGreaterThanOrEqual(1); // vnútorný vodorovný vodič (8 m / 5 m)
    // spodné hrany na teréne sa nevytvárajú
    expect(S.some(([p, q]) => p[2] < 1e-6 && q[2] < 1e-6)).toBe(false);
    // zvislé rohové hrany sú len raz
    const corners = S.filter(([p, q]) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6 && segLen([p, q]) > 7.9);
    const xy = new Set(corners.map(([p]) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`));
    expect(xy.size).toBe(corners.length);
  });

  it('mriežka stien sa dá vygenerovať aj na valcovom plášti', () => {
    const c = newObject('cylinder', [0, 0, 0], { width: 6, length: 6, height: 12 });
    const f = meshableFaces(c);
    const side = f.find((x) => x.cylinder);
    expect(side).toBeTruthy();
    const lines = meshPolylines(c, [side!.key], 5, 0.1, 0);
    const vertical = lines.filter((l) => l.length === 2 && Math.abs(l[0][2] - l[1][2]) > 11);
    expect(vertical.length).toBeGreaterThanOrEqual(Math.ceil((Math.PI * 6) / 5));
  });

  it('výpočet: plochy pokryté mrežou s okom podľa triedy sú chránené mrežovou metódou, bez mreže nechránené', () => {
    // vysoká budova (40 m) pri LPS I (R = 20 m) – horné časti stien sú zasiahnuteľné bočným úderom
    const b = newObject('building', [0, 0, 0], { width: 8, length: 8, height: 40 });
    const bare = run([b], [], { lpsClass: 'I', sampleSpacing: 2, directionSamples: 96 });
    const wallsBare = points(bare).filter((p) => p.kind === 0 && Math.abs(p.n[2]) < 0.3 && p.p[2] > 25);
    expect(wallsBare.some((p) => p.status === STATUS_UNPROTECTED)).toBe(true);

    const faces = meshableFaces(b).map((f) => f.key);
    const def = newMeshDef(b, faces, 5, 0.1, 'I');
    const conds = meshConductors(b, def, 0);
    const meshed = run([b], conds, { lpsClass: 'I', sampleSpacing: 2, directionSamples: 96 }, [def]);
    const walls = points(meshed).filter((p) => p.kind === 0 && Math.abs(p.n[2]) < 0.3 && p.p[2] > 25);
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((p) => p.status === STATUS_PROTECTED)).toBe(true);
    expect(meshed.stats.nMesh).toBeGreaterThan(0);
    // príliš veľké oko (20 m > 5 m pre LPS I) sa mrežovou metódou neuplatní
    const coarse = { ...def, spacing: 20 };
    const r2 = run([b], meshConductors(b, coarse, 0), { lpsClass: 'I', sampleSpacing: 2, directionSamples: 96 }, [coarse]);
    expect(r2.stats.nMesh ?? 0).toBe(0);
  });
});
