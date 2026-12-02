import type { Project } from '../core/model/types';
import { createProject, newObject, newRod, newConductor, newSection, newSupport } from '../core/model/factory';
import type { StandardParams } from '../core/standards/db';
import type { NormRecord } from '../core/standards/norms';

/** Ukážkový projekt: administratívna budova s plochou strechou, atikou a technológiami. */
export function sampleProject(standard?: StandardParams, norms?: NormRecord[]): Project {
  const p = createProject('Ukážka – administratívna budova', standard, 'buildings', norms);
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

/**
 * Ukážková elektrická stanica 110/22 kV (zjednodušená): dve polia 110 kV, prípojnice,
 * výkonový transformátor, prevádzková budova, oplotenie, uzemňovacia sieť a dva bleskozvodné
 * stožiare. Rozmery sú ilustračné – nejde o typové riešenie.
 */
export function sampleSubstation(standard?: StandardParams, norms?: NormRecord[]): Project {
  const p = createProject('Ukážka – elektrická stanica 110/22 kV', standard, 'substation', norms);
  p.info = {
    ...p.info,
    number: '2026-ES01',
    address: 'Ukážková lokalita',
    investor: 'Prevádzkovateľ DS, a.s.',
    description: 'Ukážkový model vonkajšej elektrickej stanice – dve polia 110 kV, transformátor T1, prevádzková budova. Rozmery sú ilustračné.',
    buildingType: 'elektrická stanica 110/22 kV',
    drawingPrefix: 'ES',
  };
  p.substation = { ...p.substation, stationType: 'transformovňa 110/22 kV', installation: 'outdoor' };
  const O = newObject;
  const objs = [
    // oplotenie
    O('fence', [0, 20, 0], { name: 'Oplotenie – sever', width: 40 }),
    O('fence', [0, -22, 0], { name: 'Oplotenie – juh', width: 40 }),
    O('fence', [-20, -1, 0], { name: 'Oplotenie – západ', width: 42, rotation: [0, 0, 90] }),
    O('fence', [20, -1, 0], { name: 'Oplotenie – východ', width: 42, rotation: [0, 0, 90] }),
    // prípojnice 110 kV na podperných izolátoroch
    O('busbar', [0, 12, 0], { name: 'Prípojnice 110 kV', width: 30, height: 7.5 }),
    ...[-12, 0, 12].map((x, i) => O('postInsulator', [x, 12, 0], { name: `Podperné izolátory PI${i + 1}`, height: 7.45, rotation: [0, 0, 90] })),
    // pole 1 – vedenie
    O('disconnector', [-6, 8, 0], { name: 'Odpojovač Q11' }),
    O('circuitBreaker', [-6, 3, 0], { name: 'Vypínač Q10' }),
    O('currentTransformer', [-6, -1, 0], { name: 'PTP T11' }),
    O('voltageTransformer', [-6, -4.5, 0], { name: 'PTN T15' }),
    O('portal', [-6, -9, 0], { name: 'Portál vedenia 110 kV', width: 10, height: 12 }),
    // pole 2 – transformátor
    O('disconnector', [6, 8, 0], { name: 'Odpojovač Q21' }),
    O('circuitBreaker', [6, 3, 0], { name: 'Vypínač Q20' }),
    O('currentTransformer', [6, -1, 0], { name: 'PTP T21' }),
    O('surgeArrester', [6, -4.5, 0], { name: 'Zvodiče prepätia F21' }),
    O('foundation', [6, -12, 0], { name: 'Základ T1', width: 8, length: 6, height: 0.3 }),
    O('powerTransformer', [6, -12, 0.3], { name: 'Transformátor T1 110/22 kV' }),
    // stavebné objekty
    O('serviceBuilding', [-11, -17, 0], { name: 'Prevádzková budova', width: 12, length: 6, height: 4 }),
    O('cableTrench', [-2, -4, 0], { name: 'Káblový kanál K1', width: 22, rotation: [0, 0, 90] }),
    // bleskozvodné stožiare (zámerne nepostačujúce – ukážka vyhodnotenia a návrhu)
    O('freestandingMast', [-16, 16, 0], { name: 'Stožiar S1', height: 22 }),
    O('freestandingMast', [16, -18, 0], { name: 'Stožiar S2', height: 22 }),
  ];
  p.objects = objs;
  const e = -0.8;
  p.lps = [
    newConductor('earthing', [[-21, -23, e], [21, -23, e], [21, 21, e], [-21, 21, e], [-21, -23, e]], 'Obvodový uzemňovací pás'),
    newConductor('earthing', [[-21, 0, e], [21, 0, e]], 'Uzemňovací pás – priečny'),
    newConductor('earthing', [[0, -23, e], [0, 21, e]], 'Uzemňovací pás – pozdĺžny'),
    newConductor('downConductor', [[-16, 16, 0.5], [-16, 16, e]], 'Pripojenie stožiara S1'),
    newConductor('downConductor', [[16, -18, 0.5], [16, -18, e]], 'Pripojenie stožiara S2'),
  ];
  const a = newSection('x', [6, 0, 0], []);
  a.name = 'cez pole T1 a transformátor';
  const b = newSection('y', [0, 3, 0], [a]);
  b.name = 'cez vypínače 110 kV';
  p.sections = [a, b];
  p.calc.lpsClass = 'II';
  p.calc.sampleSpacing = 0.75;
  return p;
}
