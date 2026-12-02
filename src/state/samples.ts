import type { Project } from '../core/model/types';
import { createProject, newObject, newRod, newConductor, newSection, newSupport } from '../core/model/factory';
import type { StandardParams } from '../core/standards/db';

/** Ukážkový projekt: administratívna budova s plochou strechou, atikou a technológiami. */
export function sampleProject(standard?: StandardParams): Project {
  const p = createProject('Ukážka – administratívna budova', standard);
  p.info = {
    ...p.info,
    number: '2026-001',
    address: 'Ukážková 1, Bratislava',
    investor: 'Investor, s.r.o.',
    designer: '',
    description: 'Ukážkový model – plochá strecha s atikou, VZT, klimatizačné jednotky, FV panely, komín.',
    buildingType: 'administratívna budova',
  };
  const H = 9;
  const building = newObject('building', [0, 0, 0], { name: 'Budova', width: 24, length: 16, height: H });
  const parapet = newObject('parapet', [0, 0, H], { name: 'Atika', width: 24, length: 16, height: 0.6 });
  const roofBox = newObject('rooftopStructure', [-7, 3, H], { name: 'Strojovňa výťahu', width: 5, length: 4, height: 3 });
  const hvac = newObject('hvacUnit', [4, 4.5, H], { name: 'VZT jednotka' });
  const ac1 = newObject('acUnit', [8, -4, H], { name: 'Klimatizácia 1' });
  const ac2 = newObject('acUnit', [8, -1.5, H], { name: 'Klimatizácia 2' });
  const chimney = newObject('chimney', [-9.5, -5, H], { name: 'Komín', height: 2.2 });
  const pv = newObject('pvArray', [-2, -3.5, H], { name: 'FV panely', width: 9, length: 5 });
  const vent = newObject('ventPipe', [1, 1, H], { name: 'Vetrací vývod' });
  p.objects = [building, parapet, roofBox, hvac, ac1, ac2, chimney, pv, vent];

  const z = H + 0.6;
  const zr = z + 0.15; // vedenie na podperách nad hranou atiky
  const ring = newConductor('airTermination', [[-11.85, -7.85, zr], [11.85, -7.85, zr], [11.85, 7.85, zr], [-11.85, 7.85, zr], [-11.85, -7.85, zr]], 'Obvodové vedenie na atike');
  p.lps = [
    ring,
    newRod([-7, 3, H + 3], 1.5, 'T1'),
    newRod([4, 6.2, H], 3.0, 'T2'),
    newRod([4, 2.8, H], 3.0, 'T3'),
    newRod([9.5, -2.75, H], 2.5, 'T4'),
    newRod([-9.5, -6.2, H], 3.5, 'T5'),
    newRod([-6.8, -6.5, H], 2.5, 'T6'),
    newRod([2.8, -6.5, H], 2.5, 'T7'),
    newRod([-6.8, -0.5, H], 2.0, 'T8'),
    newRod([2.8, -0.5, H], 2.0, 'T9'),
    newSupport([-11.85, 0, z], 0.15),
    newSupport([11.85, 0, z], 0.15),
    newSupport([0, -7.85, z], 0.15),
    newSupport([0, 7.85, z], 0.15),
    newConductor('downConductor', [[-12, -8, z], [-12, -8, 0]], 'Zvod Z1'),
    newConductor('downConductor', [[12, -8, z], [12, -8, 0]], 'Zvod Z2'),
    newConductor('downConductor', [[12, 8, z], [12, 8, 0]], 'Zvod Z3'),
    newConductor('downConductor', [[-12, 8, z], [-12, 8, 0]], 'Zvod Z4'),
    newConductor('earthing', [[-13, -9, -0.8], [13, -9, -0.8], [13, 9, -0.8], [-13, 9, -0.8], [-13, -9, -0.8]], 'Uzemnenie – obvodový zemnič'),
  ];
  const a = newSection('x', [4, 0, 0], []);
  const b = newSection('y', [0, -3.5, 0], [a]);
  p.sections = [a, b];
  p.calc.lpsClass = 'III';
  return p;
}
