import { useState } from 'react';
import { useStore, findItem, selectedGroup } from '../../state/store';
import type { SceneObject, LpsElement, Vec3, ConductorRole } from '../../core/model/types';
import { KIND_MAP, kindLabel, CONDUCTOR_ROLES, MATERIALS } from '../../core/model/catalog';
import { NumInput, Row, Check, Group, TextInput, fmtNum } from '../common';
import { deleteSelection, duplicateSelection, saveSelectionAsCustom, openMeshDialog, applyMesh, removeMesh, sectionThroughSelected } from '../../state/actions';

function Vec3Input({ value, onChange }: { value: Vec3; onChange: (v: Vec3) => void }) {
  return (
    <span className="vec3">
      {(['X', 'Y', 'Z'] as const).map((ax, k) => (
        <span key={ax} className="vec3-item">
          <span className={`ax ax-${ax}`}>{ax}</span>
          <NumInput
            value={value[k]}
            onChange={(v) => {
              const n = [...value] as Vec3;
              n[k] = v;
              onChange(n);
            }}
            width={58}
          />
        </span>
      ))}
    </span>
  );
}

function LayerSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const layers = useStore((s) => s.project.layers);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {layers.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </select>
  );
}

function MaterialInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <>
      <input className="text" list="materials" value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id="materials">
        {MATERIALS.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </>
  );
}

function CopyTools() {
  const [n, setN] = useState(3);
  const [d, setD] = useState<Vec3>([2, 0, 0]);
  const [name, setName] = useState('');
  const selection = useStore((s) => s.selection);
  const project = useStore((s) => s.project);
  const anyObj = selection.some((id) => project.objects.some((o) => o.id === id));
  return (
    <>
      <Group title="Kopírovanie">
        <div className="btn-row">
          <button onClick={() => duplicateSelection([1, 1, 0])} title="Ctrl+D">
            Duplikovať
          </button>
          <button className="danger" onClick={deleteSelection} title="Delete">
            Vymazať
          </button>
        </div>
        <Row label="Počet kópií">
          <NumInput kind="count" value={n} min={1} max={200} onChange={setN} />
        </Row>
        <Row label="Posun kópie">
          <Vec3Input value={d} onChange={setD} />
        </Row>
        <button onClick={() => duplicateSelection(d, n)}>Vytvoriť pole kópií</button>
      </Group>
      {anyObj && (
        <Group title="Vlastný objekt">
          <Row label="Názov">
            <input className="text" value={name} placeholder="napr. Strešná nadstavba typ A" onChange={(e) => setName(e.target.value)} />
          </Row>
          <button
            onClick={() => {
              if (saveSelectionAsCustom(name.trim() || 'Vlastný objekt')) setName('');
            }}
          >
            Uložiť označené ako vlastný objekt
          </button>
        </Group>
      )}
    </>
  );
}

function ObjectProps({ o }: { o: SceneObject }) {
  const commit = useStore((s) => s.commit);
  const focus = useStore((s) => s.requestView);
  const def = KIND_MAP[o.kind];
  const upd = (fn: (x: SceneObject) => void) =>
    commit((p) => {
      const x = p.objects.find((q) => q.id === o.id);
      if (x) fn(x);
    });
  return (
    <>
      <Group title={kindLabel(o.kind)} actions={<button className="link" onClick={() => focus('selection')}>Priblížiť</button>}>
        <Row label="Názov">
          <TextInput value={o.name} onChange={(v) => upd((x) => (x.name = v))} />
        </Row>
        <Row label="Vrstva">
          <LayerSelect value={o.layerId} onChange={(v) => upd((x) => (x.layerId = v))} />
        </Row>
        {def?.hint && <div className="hint">{def.hint}</div>}
      </Group>
      <Group title="Poloha a natočenie">
        <Row label="Poloha (stred podstavy)">
          <Vec3Input value={o.position} onChange={(v) => upd((x) => (x.position = v))} />
        </Row>
        <Row label="Natočenie Z">
          <NumInput kind="deg" value={o.rotation[2]} onChange={(v) => upd((x) => (x.rotation = [x.rotation[0], x.rotation[1], v]))} />
        </Row>
        <Row label="Natočenie X / Y">
          <span className="pair">
            <NumInput kind="deg" value={o.rotation[0]} onChange={(v) => upd((x) => (x.rotation = [v, x.rotation[1], x.rotation[2]]))} width={50} />
            <NumInput kind="deg" value={o.rotation[1]} onChange={(v) => upd((x) => (x.rotation = [x.rotation[0], v, x.rotation[2]]))} width={50} />
          </span>
        </Row>
      </Group>
      <Group title="Rozmery">
        <Row label={def?.round ? 'Priemer (šírka)' : 'Šírka (X)'}>
          <NumInput value={o.width} min={0.01} onChange={(v) => upd((x) => { x.width = v; if (def?.round) x.length = v; })} />
        </Row>
        {!def?.round && !def?.hideLength && (
          <Row label="Dĺžka (Y)">
            <NumInput value={o.length} min={0.01} onChange={(v) => upd((x) => (x.length = v))} />
          </Row>
        )}
        <Row label="Výška (Z)">
          <NumInput value={o.height} min={0.01} onChange={(v) => upd((x) => (x.height = v))} />
        </Row>
        <Row label="Horná hrana (abs.)">
          <span className="ro">{fmtNum(o.position[2] + o.height, 3)} m</span>
        </Row>
        {def?.params.map((pd) => (
          <Row key={pd.key} label={pd.label}>
            <NumInput
              kind={pd.unit === 'm' ? 'len' : pd.unit}
              value={o.params[pd.key] ?? pd.default}
              min={pd.min}
              max={pd.max}
              onChange={(v) => upd((x) => (x.params = { ...x.params, [pd.key]: v }))}
            />
          </Row>
        ))}
        {o.kind === 'custom' && <div className="hint">Vlastný objekt z {o.parts?.length ?? 0} častí – zmena rozmerov mení mierku častí.</div>}
      </Group>
      <Group title="Materiál a ochrana">
        <Row label="Materiál">
          <MaterialInput value={o.material} onChange={(v) => upd((x) => (x.material = v))} />
        </Row>
        <Row label="Farba">
          <input type="color" value={o.color ?? def?.color ?? '#b9c2cc'} onChange={(e) => upd((x) => (x.color = e.target.value))} />
        </Row>
        <Check label="Vyhodnocovať ako chránenú časť" checked={o.protect} onChange={(v) => upd((x) => (x.protect = v))} />
        <Check
          label="Náhodná zachytávacia sústava (kovový objekt)"
          title="Objekt sa uplatní ako zachytávač a sám sa nevyhodnocuje. Vhodnosť (materiál, hrúbka podľa normy) overí projektant."
          checked={o.naturalAirTermination}
          onChange={(v) => upd((x) => (x.naturalAirTermination = v))}
        />
      </Group>
      <ObjectMesh o={o} />
      <Group title="Rez cez objekt">
        <div className="btn-row">
          <button onClick={() => sectionThroughSelected('x')} title="Zvislý rez rovinou x = stred objektu">Rez X</button>
          <button onClick={() => sectionThroughSelected('y')} title="Zvislý rez rovinou y = stred objektu">Rez Y</button>
        </div>
      </Group>
    </>
  );
}

function ObjectMesh({ o }: { o: SceneObject }) {
  const mesh = useStore((s) => s.project.meshes.find((m) => m.objectId === o.id));
  return (
    <Group title="Mrežová sústava">
      {mesh ? (
        <>
          <div className="small">
            {mesh.faces.length} plôch, oko {mesh.spacing} m{mesh.lpsClass ? ` (LPS ${mesh.lpsClass})` : ''}, odsadenie {mesh.offset} m
          </div>
          <div className="btn-row">
            <button onClick={() => openMeshDialog(o.id)}>Upraviť…</button>
            <button onClick={() => applyMesh(mesh)} title="Prepočíta vodiče podľa aktuálneho tvaru a polohy objektu">
              Prepočítať
            </button>
          </div>
        </>
      ) : (
        <button onClick={() => openMeshDialog(o.id)} title="Mreža na strechu, šikmé plochy aj steny objektu">
          Pridať mrežu (strecha, steny)…
        </button>
      )}
    </Group>
  );
}

function MeshGroupProps({ id }: { id: string }) {
  const project = useStore((s) => s.project);
  const def = project.meshes.find((m) => m.id === id);
  const conds = project.lps.filter((e) => e.type === 'conductor' && e.group === id);
  let L = 0;
  for (const e of conds) if (e.type === 'conductor') for (let i = 0; i + 1 < e.points.length; i++) L += Math.hypot(e.points[i + 1][0] - e.points[i][0], e.points[i + 1][1] - e.points[i][1], e.points[i + 1][2] - e.points[i][2]);
  const obj = def && project.objects.find((o) => o.id === def.objectId);
  return (
    <Group title={def?.name ?? 'Mrežová sústava'}>
      <table className="kv small">
        <tbody>
          <tr><td>Objekt</td><td>{obj?.name ?? '— (odstránený)'}</td></tr>
          <tr><td>Plôch</td><td>{def?.faces.length ?? '—'}</td></tr>
          <tr><td>Oko</td><td>{def ? `${def.spacing} m${def.lpsClass ? ` (LPS ${def.lpsClass})` : ''}` : '—'}</td></tr>
          <tr><td>Vodičov / dĺžka</td><td>{conds.length} / {fmtNum(L, 1)} m</td></tr>
        </tbody>
      </table>
      <div className="hint">Klik na vodič označí celú mrežu, Alt + klik iba jeden vodič.</div>
      {def && obj && (
        <div className="btn-row">
          <button onClick={() => openMeshDialog(obj.id)}>Upraviť…</button>
          <button onClick={() => applyMesh(def)}>Prepočítať</button>
          <button className="danger" onClick={() => removeMesh(def.id)}>Odstrániť</button>
        </div>
      )}
    </Group>
  );
}

function RodProps({ e }: { e: Extract<LpsElement, { type: 'rod' }> }) {
  const commit = useStore((s) => s.commit);
  const upd = (fn: (x: typeof e) => void) =>
    commit((p) => {
      const x = p.lps.find((q) => q.id === e.id);
      if (x && x.type === 'rod') fn(x);
    });
  return (
    <Group title="Zachytávacia tyč">
      <Row label="Označenie">
        <TextInput value={e.name} onChange={(v) => upd((x) => (x.name = v))} />
      </Row>
      <Row label="Vrstva">
        <LayerSelect value={e.layerId} onChange={(v) => upd((x) => (x.layerId = v))} />
      </Row>
      <Row label="Päta tyče">
        <Vec3Input value={e.base} onChange={(v) => upd((x) => (x.base = v))} />
      </Row>
      <Row label="Dĺžka (výška nad pätou)">
        <NumInput value={e.height} min={0.01} onChange={(v) => upd((x) => (x.height = v))} />
      </Row>
      <Row label="Hrot (abs. výška)">
        <NumInput value={e.base[2] + e.height} onChange={(v) => upd((x) => (x.height = Math.max(0.01, v - x.base[2])))} />
      </Row>
      <Row label="Priemer">
        <NumInput value={e.diameter} min={0.001} onChange={(v) => upd((x) => (x.diameter = v))} />
      </Row>
      <Row label="Materiál">
        <MaterialInput value={e.material} onChange={(v) => upd((x) => (x.material = v))} />
      </Row>
      <Check label="Uplatniť vo výpočte ako zachytávač" checked={e.interceptor} onChange={(v) => upd((x) => (x.interceptor = v))} />
    </Group>
  );
}

function ConductorProps({ e }: { e: Extract<LpsElement, { type: 'conductor' }> }) {
  const commit = useStore((s) => s.commit);
  const vsel = useStore((s) => s.vertexSel);
  const set = useStore((s) => s.set);
  const upd = (fn: (x: typeof e) => void) =>
    commit((p) => {
      const x = p.lps.find((q) => q.id === e.id);
      if (x && x.type === 'conductor') fn(x);
    });
  let L = 0;
  for (let i = 0; i + 1 < e.points.length; i++) L += Math.hypot(...([0, 1, 2].map((k) => e.points[i + 1][k] - e.points[i][k]) as [number, number, number]));
  return (
    <>
      <Group title="Vodič">
        <Row label="Názov">
          <TextInput value={e.name} onChange={(v) => upd((x) => (x.name = v))} />
        </Row>
        <Row label="Druh">
          <select
            value={e.role}
            onChange={(ev) =>
              upd((x) => {
                const r = CONDUCTOR_ROLES.find((q) => q.role === ev.target.value)!;
                x.role = ev.target.value as ConductorRole;
                x.interceptor = r.interceptor;
                x.layerId = r.layerId;
              })
            }
          >
            {CONDUCTOR_ROLES.map((r) => (
              <option key={r.role} value={r.role}>
                {r.label}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Vrstva">
          <LayerSelect value={e.layerId} onChange={(v) => upd((x) => (x.layerId = v))} />
        </Row>
        <Row label="Priemer">
          <NumInput value={e.diameter} min={0.001} onChange={(v) => upd((x) => (x.diameter = v))} />
        </Row>
        <Row label="Materiál">
          <MaterialInput value={e.material} onChange={(v) => upd((x) => (x.material = v))} />
        </Row>
        <Check label="Uplatniť vo výpočte ako zachytávač" checked={e.interceptor} onChange={(v) => upd((x) => (x.interceptor = v))} />
        <Row label="Dĺžka trasy">
          <span className="ro">{fmtNum(L, 2)} m</span>
        </Row>
      </Group>
      <Group
        title={`Body trasy (${e.points.length})`}
        actions={
          <button className="link" onClick={() => upd((x) => x.points.reverse())} title="Otočiť poradie bodov">
            ⇄
          </button>
        }
      >
        <div className="hint">Bod označíte kliknutím na guľôčku v 3D a posuniete manipulátorom, alebo zadajte súradnice.</div>
        <table className="pts">
          <tbody>
            {e.points.map((p, i) => (
              <tr key={i} className={vsel?.id === e.id && vsel.index === i ? 'sel' : ''}>
                <td className="idx" onClick={() => set({ vertexSel: { id: e.id, index: i } })}>
                  {i + 1}
                </td>
                {[0, 1, 2].map((k) => (
                  <td key={k}>
                    <NumInput
                      value={p[k]}
                      width={52}
                      onChange={(v) =>
                        upd((x) => {
                          x.points[i] = [...x.points[i]] as Vec3;
                          x.points[i][k] = v;
                        })
                      }
                    />
                  </td>
                ))}
                <td>
                  <button
                    className="icon small"
                    title="Vložiť bod za tento"
                    onClick={() =>
                      upd((x) => {
                        const a = x.points[i], b = x.points[i + 1] ?? [a[0] + 1, a[1], a[2]];
                        x.points.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
                      })
                    }
                  >
                    +
                  </button>
                  <button
                    className="icon small"
                    title="Vymazať bod"
                    disabled={e.points.length <= 2}
                    onClick={() => upd((x) => x.points.splice(i, 1))}
                  >
                    −
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Group>
    </>
  );
}

function SupportProps({ e }: { e: Extract<LpsElement, { type: 'support' }> }) {
  const commit = useStore((s) => s.commit);
  const upd = (fn: (x: typeof e) => void) =>
    commit((p) => {
      const x = p.lps.find((q) => q.id === e.id);
      if (x && x.type === 'support') fn(x);
    });
  return (
    <Group title="Podpera vedenia">
      <Row label="Poloha">
        <Vec3Input value={e.position} onChange={(v) => upd((x) => (x.position = v))} />
      </Row>
      <Row label="Výška">
        <NumInput value={e.height} min={0.01} onChange={(v) => upd((x) => (x.height = v))} />
      </Row>
      <Row label="Materiál">
        <MaterialInput value={e.material} onChange={(v) => upd((x) => (x.material = v))} />
      </Row>
    </Group>
  );
}

export function PropertiesPanel() {
  const selection = useStore((s) => s.selection);
  const project = useStore((s) => s.project);
  const mode = useStore((s) => s.transformMode);
  const set = useStore((s) => s.set);
  if (!selection.length) {
    return (
      <div className="props-empty">
        <p>Nie je označený žiadny objekt.</p>
        <ul className="hint-list">
          <li>Kliknutím na objekt ho označíte, so Shift/Ctrl pridáte k výberu.</li>
          <li>Objekty vkladajte z knižnice vľavo. Strešné prvky sa vložia na vrch označeného objektu.</li>
          <li>Myšou: ľavé tlačidlo – otáčanie, pravé – posun, koliesko – priblíženie.</li>
          <li>Klávesy: W / E / R – posun / otáčanie / rozmery, Ctrl+Z / Ctrl+Y, Ctrl+D, Delete, F – priblížiť výber.</li>
        </ul>
        <div className="stats">
          <div>Objekty: {project.objects.length}</div>
          <div>Prvky bleskozvodu: {project.lps.length}</div>
          <div>Rezy: {project.sections.length}</div>
        </div>
      </div>
    );
  }
  const single = selection.length === 1 ? findItem(project, selection[0]) : null;
  const group = selectedGroup(project, selection);
  return (
    <div>
      <div className="mode-row">
        {(['translate', 'rotate', 'scale'] as const).map((m) => (
          <button key={m} className={mode === m ? 'on' : ''} onClick={() => set({ transformMode: m })} title={m === 'translate' ? 'W' : m === 'rotate' ? 'E' : 'R'}>
            {m === 'translate' ? 'Posun' : m === 'rotate' ? 'Otočenie' : 'Rozmery'}
          </button>
        ))}
      </div>
      {single?.obj && <ObjectProps o={single.obj} />}
      {single?.el?.type === 'rod' && <RodProps e={single.el} />}
      {single?.el?.type === 'conductor' && <ConductorProps e={single.el} />}
      {single?.el?.type === 'support' && <SupportProps e={single.el} />}
      {!single && group && <MeshGroupProps id={group} />}
      {!single && !group && <Group title={`Označených prvkov: ${selection.length}`}>{null}</Group>}
      <CopyTools />
    </div>
  );
}
