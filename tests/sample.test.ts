import { describe, it, expect } from 'vitest';
import { sampleProject } from '../src/state/samples';
import { runRollingSphere } from '../src/core/rsm/engine';
import { parseProject, serializeProject } from '../src/core/io/project';

describe('ukážkový projekt', () => {
  it('výpočet prebehne a výsledok sa zachová pri uložení/načítaní', () => {
    const p = sampleProject();
    const t = Date.now();
    const r = runRollingSphere({ objects: p.objects, lps: p.lps, calc: p.calc, standard: p.standard });
    const dt = Date.now() - t;
    expect(r.stats.nPoints).toBeGreaterThan(1000);
    expect(dt).toBeLessThan(60000);
    p.result = r;
    const q = parseProject(serializeProject(p));
    expect(q.result!.inputHash).toBe(r.inputHash);
    expect(q.objects.length).toBe(p.objects.length);
    expect(q.sections.length).toBe(2);
  });
});
