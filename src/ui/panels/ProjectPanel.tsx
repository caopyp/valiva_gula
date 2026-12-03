import { useStore, currentRadius } from '../../state/store';
import { NumInput, Row, Check, Group, TextInput } from '../common';
import { LPS_CLASSES, loadStandardDb, type LpsClass } from '../../core/standards/db';
import type { ProjectInfo, SubstationInfo } from '../../core/model/types';
import { loadNormDb, normEditionText, normIssues, MODULE_LABEL } from '../../core/standards/norms';

const INFO_FIELDS: { key: keyof ProjectInfo; label: string }[] = [
  { key: 'number', label: 'Číslo zákazky' },
  { key: 'buildingType', label: 'Druh stavby' },
  { key: 'address', label: 'Miesto stavby' },
  { key: 'investor', label: 'Investor' },
  { key: 'designer', label: 'Vypracoval' },
  { key: 'company', label: 'Spoločnosť' },
  { key: 'date', label: 'Dátum' },
  { key: 'drawingPrefix', label: 'Predpona č. výkresu' },
];

export function ProjectPanel() {
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const set = useStore((s) => s.set);
  const c = project.calc;
  const updCalc = (fn: (x: typeof c) => void) => commit((p) => fn(p.calc));
  return (
    <div>
      <Group title="Projekt">
        <Row label="Názov projektu">
          <TextInput value={project.name} onChange={(v) => commit((p) => (p.name = v))} />
        </Row>
        {INFO_FIELDS.map((f) => (
          <Row key={f.key} label={f.label}>
            <TextInput value={project.info[f.key]} onChange={(v) => commit((p) => (p.info[f.key] = v))} />
          </Row>
        ))}
        <Row label="Popis">
          <textarea className="text" rows={3} defaultValue={project.info.description} onBlur={(e) => e.target.value !== project.info.description && commit((p) => (p.info.description = e.target.value))} />
        </Row>
        <Row label="Jednotky zadávania">
          <select value={project.units} onChange={(e) => commit((p) => (p.units = e.target.value as 'm' | 'mm'))}>
            <option value="m">metre (m)</option>
            <option value="mm">milimetre (mm)</option>
          </select>
        </Row>
      </Group>

      {project.mode === 'substation' && <SubstationGroup />}

      <Group title="Nastavenia výpočtu">
        <Row label="Trieda LPS">
          <select value={c.lpsClass} onChange={(e) => updCalc((x) => (x.lpsClass = e.target.value as LpsClass))}>
            {LPS_CLASSES.map((k) => (
              <option key={k} value={k}>
                LPS {k} – R = {project.standard.classes[k].sphereRadius} m
              </option>
            ))}
          </select>
        </Row>
        <Row label="Polomer gule" hint="Ručné zadanie prepíše hodnotu z normovej databázy">
          <span className="pair">
            <Check label="ručne" checked={c.radiusOverride != null} onChange={(v) => updCalc((x) => (x.radiusOverride = v ? currentRadius(project) : null))} />
            {c.radiusOverride != null ? <NumInput value={c.radiusOverride} min={1} onChange={(v) => updCalc((x) => (x.radiusOverride = v))} /> : <b>{currentRadius(project)} m</b>}
          </span>
        </Row>
        <Row label="Rozostup kontrolných bodov" hint="Menší rozostup = presnejšie vyhodnotenie, dlhší výpočet">
          <NumInput value={c.sampleSpacing} min={0.05} max={5} onChange={(v) => updCalc((x) => (x.sampleSpacing = v))} />
        </Row>
        <Row label="Výpočtová tolerancia" hint="Prienik gule do okolitých prvkov do tejto hodnoty sa považuje za dotyk">
          <NumInput value={c.tolerance} min={0.0001} max={0.5} onChange={(v) => updCalc((x) => (x.tolerance = v))} />
        </Row>
        <Row label="Pásmo na preverenie" hint="Chránené body s rezervou menšou ako táto hodnota sa označia oranžovo">
          <NumInput value={c.reviewBand} min={0} max={5} onChange={(v) => updCalc((x) => (x.reviewBand = v))} />
        </Row>
        <Row label="Smerov na bod" hint="Hustota hrubého prehľadávania polôh gule">
          <NumInput kind="count" value={c.directionSamples} min={48} max={1000} onChange={(v) => updCalc((x) => (x.directionSamples = v))} />
        </Row>
        <Row label="Úroveň terénu">
          <NumInput value={c.groundLevel} onChange={(v) => updCalc((x) => (x.groundLevel = v))} />
        </Row>
        <Check label="Vyhodnocovať zvislé steny (bočné údery)" checked={c.evaluateWalls} onChange={(v) => updCalc((x) => (x.evaluateWalls = v))} />
      </Group>

      <Group title="Normové podklady">
        <table className="kv small">
          <tbody>
            <tr><td>Norma</td><td>{project.standard.id}</td></tr>
            <tr><td>Vydanie</td><td>{project.standard.edition}</td></tr>
            {LPS_CLASSES.map((k) => (
              <tr key={k}>
                <td>LPS {k}</td>
                <td>
                  R = {project.standard.classes[k].sphereRadius} m, oko {project.standard.classes[k].meshSize} m
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="btn-row">
          <button onClick={() => commit((p) => (p.standard = loadStandardDb()))} title="Prevezme aktuálne hodnoty z normovej databázy programu">
            Načítať z normovej databázy
          </button>
          <button onClick={() => set({ dialog: 'settings' })}>Upraviť databázu…</button>
        </div>
      </Group>

      <Group title="Databáza noriem (snímka v projekte)">
        <table className="kv small">
          <tbody>
            {project.norms.map((n) => {
              const iss = normIssues(n);
              return (
                <tr key={n.id}>
                  <td title={MODULE_LABEL[n.module]}>{normEditionText(n)}</td>
                  <td className={iss.length ? 'rev' : 'ok'}>{iss.length ? `neúplné (${iss.length})` : 'overené'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button onClick={() => commit((p) => (p.norms = loadNormDb()))} title="Prevezme aktuálny stav databázy noriem programu do projektu">
          Načítať z databázy noriem
        </button>
      </Group>
    </div>
  );
}

function OptNum({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <span className="pair">
      <Check label="zadané" checked={value != null} onChange={(v) => onChange(v ? 0 : null)} />
      {value != null && <NumInput kind="plain" value={value} min={0} onChange={onChange} />}
    </span>
  );
}

/** Údaje o elektrickej stanici – zadáva projektant; program ich nedopĺňa. */
function SubstationGroup() {
  const s = useStore((st) => st.project.substation);
  const commit = useStore((st) => st.commit);
  const upd = (fn: (x: SubstationInfo) => void) => commit((p) => fn(p.substation));
  return (
    <Group title="Elektrická stanica">
      <Row label="Druh stanice">
        <TextInput value={s.stationType} onChange={(v) => upd((x) => (x.stationType = v))} />
      </Row>
      <Row label="Vyhotovenie">
        <select value={s.installation} onChange={(e) => upd((x) => (x.installation = e.target.value as SubstationInfo['installation']))}>
          <option value="">nezadané</option>
          <option value="outdoor">vonkajšie</option>
          <option value="indoor">vnútorné</option>
        </select>
      </Row>
      <Row label="Menovité napätie Un [kV]">
        <OptNum value={s.nominalVoltageKv} onChange={(v) => upd((x) => (x.nominalVoltageKv = v))} />
      </Row>
      <Row label="Najvyššie napätie Um [kV]">
        <OptNum value={s.highestVoltageKv} onChange={(v) => upd((x) => (x.highestVoltageKv = v))} />
      </Row>
      <Row label="Atmosférické impulzné výdržné napätie [kV]">
        <OptNum value={s.lightningImpulseKv} onChange={(v) => upd((x) => (x.lightningImpulseKv = v))} />
      </Row>
      <Row label="Spínacie impulzné výdržné napätie [kV]">
        <OptNum value={s.switchingImpulseKv} onChange={(v) => upd((x) => (x.switchingImpulseKv = v))} />
      </Row>
      <Row label="Druh zariadenia / izolácia">
        <TextInput value={s.equipmentType} onChange={(v) => upd((x) => (x.equipmentType = v))} />
      </Row>
      <div className="hint">Parametre sú vstupom pre kontrolu elektrických vzdialeností podľa STN EN IEC 61936-1 (ďalšia etapa). Program ich nedopĺňa odhadom.</div>
    </Group>
  );
}
