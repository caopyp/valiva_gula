import { useState } from 'react';
import { useStore } from '../../state/store';
import { KINDS, CONDUCTOR_ROLES, type LibraryCategory } from '../../core/model/catalog';
import { insertObject, insertPreset, PRESETS, insertCustom, insertRodNumeric, perimeterConductor } from '../../state/actions';
import type { CustomObjectDef } from '../../core/model/types';
import { NumInput } from '../common';

const CATS: { id: LibraryCategory; label: string }[] = [
  { id: 'budovy', label: 'Budovy' },
  { id: 'strechy', label: 'Strechy' },
  { id: 'technologie', label: 'Technologické zariadenia' },
];

function Section({ title, children, open: open0 = true }: { title: string; children: React.ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(open0);
  return (
    <div className="lib-section">
      <div className="lib-title" onClick={() => setOpen(!open)}>
        <span>{open ? '▾' : '▸'}</span> {title}
      </div>
      {open && <div className="lib-items">{children}</div>}
    </div>
  );
}

export function LeftPanel() {
  const tool = useStore((s) => s.tool);
  const role = useStore((s) => s.conductorRole);
  const setTool = useStore((s) => s.setTool);
  const rodHeight = useStore((s) => s.rodHeight);
  const drawOffset = useStore((s) => s.drawOffset);
  const set = useStore((s) => s.set);
  const project = useStore((s) => s.project);
  const globalLib = useStore((s) => s.globalLibrary);
  const removeCustom = useStore((s) => s.removeCustom);
  const commit = useStore((s) => s.commit);
  const custom: CustomObjectDef[] = [...globalLib];
  for (const c of project.customLibrary) if (!custom.some((x) => x.id === c.id)) custom.push(c);

  return (
    <aside className="left-panel">
      <div className="panel-head">Knižnica objektov</div>
      <div className="panel-scroll">
        {CATS.map((c) => (
          <Section key={c.id} title={c.label}>
            {c.id === 'budovy' &&
              PRESETS.map((p) => (
                <button key={p.id} className="lib-item preset" onClick={() => insertPreset(p.id)} title="Vloží zostavu budovy so strechou">
                  ⊞ {p.label}
                </button>
              ))}
            {KINDS.filter((k) => k.category === c.id).map((k) => (
              <button key={k.kind} className="lib-item" onClick={() => insertObject(k.kind)} title={k.onRoof ? 'Ak je označený objekt, vloží sa na jeho vrch' : undefined}>
                <span className="swatch" style={{ background: k.color }} />
                {k.label}
              </button>
            ))}
          </Section>
        ))}

        <Section title="Prvky bleskozvodu">
          <div className="lib-sub">Zachytávacie tyče</div>
          <button className={`lib-item ${tool === 'rod' ? 'active' : ''}`} onClick={() => setTool(tool === 'rod' ? 'select' : 'rod')}>
            <span className="swatch" style={{ background: '#e6c200' }} />
            Tyč – umiestniť kliknutím
          </button>
          <button className="lib-item" onClick={insertRodNumeric} title="Vloží tyč na stred vrchu označeného objektu">
            <span className="swatch" style={{ background: '#e6c200' }} />
            Tyč – vložiť na označený objekt
          </button>
          <div className="lib-opt">
            Výška tyče <NumInput value={rodHeight} min={0.1} onChange={(v) => set({ rodHeight: v })} width={60} />
          </div>
          <div className="lib-sub">Vodiče (body a spojnice)</div>
          {CONDUCTOR_ROLES.map((r) => (
            <button
              key={r.role}
              className={`lib-item ${tool === 'conductor' && role === r.role ? 'active' : ''}`}
              onClick={() => (tool === 'conductor' && role === r.role ? setTool('select') : setTool('conductor', r.role))}
            >
              <span className="swatch line" style={{ background: r.role === 'earthing' ? '#7a5a2a' : r.role === 'downConductor' ? '#d08c00' : '#e6c200' }} />
              {r.label}
            </button>
          ))}
          <button className="lib-item" onClick={perimeterConductor} title="Vytvorí uzavreté vedenie po hornom obvode označeného objektu">
            <span className="swatch line" style={{ background: '#e6c200' }} />
            Obvodové vedenie na označenom objekte
          </button>
          <div className="lib-opt">
            Výška vedenia nad povrchom <NumInput value={drawOffset} min={0} onChange={(v) => set({ drawOffset: v })} width={60} />
          </div>
          <button className={`lib-item ${tool === 'support' ? 'active' : ''}`} onClick={() => setTool(tool === 'support' ? 'select' : 'support')}>
            <span className="swatch" style={{ background: '#8a8f96' }} />
            Podpera vedenia
          </button>
          <div className="lib-note">Náhodné zachytávacie sústavy: označte kovový objekt a vo vlastnostiach zapnite „Náhodná zachytávacia sústava“.</div>
        </Section>

        <Section title="Vlastné objekty" open={custom.length > 0}>
          {custom.length === 0 && <div className="lib-note">Označte objekty v modeli a vo vlastnostiach zvoľte „Uložiť ako vlastný objekt“.</div>}
          {custom.map((c) => (
            <div key={c.id} className="lib-row">
              <button className="lib-item" onClick={() => insertCustom(c)} title={`${c.parts.length} častí, ${c.baseSize.join(' × ')} m`}>
                <span className="swatch" style={{ background: '#a9b4bf' }} />
                {c.name}
              </button>
              <button className="icon small" title="Odstrániť z knižnice" onClick={() => confirm(`Odstrániť „${c.name}“ z knižnice?`) && removeCustom(c.id)}>
                ×
              </button>
            </div>
          ))}
        </Section>

        <Section title="Vrstvy">
          {project.layers.map((l) => (
            <div key={l.id} className="layer-row">
              <input
                type="checkbox"
                title="Zobraziť / skryť"
                checked={l.visible}
                onChange={(e) =>
                  commit((p) => {
                    const x = p.layers.find((q) => q.id === l.id);
                    if (x) x.visible = e.target.checked;
                  })
                }
              />
              <span className="swatch" style={{ background: l.color }} />
              <span className="layer-name">{l.name}</span>
              <span className="layer-count">{project.objects.filter((o) => o.layerId === l.id).length + project.lps.filter((o) => o.layerId === l.id).length}</span>
              <button
                className={`icon small ${l.locked ? 'on' : ''}`}
                title={l.locked ? 'Odomknúť vrstvu' : 'Zamknúť vrstvu'}
                onClick={() =>
                  commit((p) => {
                    const x = p.layers.find((q) => q.id === l.id);
                    if (x) x.locked = !x.locked;
                  })
                }
              >
                {l.locked ? '🔒' : '🔓'}
              </button>
            </div>
          ))}
        </Section>
      </div>
    </aside>
  );
}
