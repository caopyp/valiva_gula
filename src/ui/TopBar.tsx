import { useState } from 'react';
import { useStore, currentRadius } from '../state/store';
import { runCalculation, cancelCalculation } from '../state/calc';
import { LPS_CLASSES, type LpsClass } from '../core/standards/db';
import { APP_NAME } from '../core/version';

function Menu({ label, title, children }: { label: string; title?: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="menu" onMouseLeave={() => setOpen(false)}>
      <button title={title} onClick={() => setOpen(!open)}>
        {label} ▾
      </button>
      {open && <div className="menu-pop">{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function TopBar() {
  const project = useStore((s) => s.project);
  const past = useStore((s) => s.past.length);
  const future = useStore((s) => s.future.length);
  const dirty = useStore((s) => s.dirty);
  const running = useStore((s) => s.calc.running);
  const st = useStore.getState;
  const set = useStore((s) => s.set);
  const commit = useStore((s) => s.commit);
  const requestView = useStore((s) => s.requestView);
  const ortho = useStore((s) => s.ortho);
  return (
    <header className="topbar">
      <div className="brand" title={`${APP_NAME} – návrh a kontrola bleskozvodov`}>
        <span className="logo">⚡</span> {APP_NAME}
      </div>
      <div className="tb-group">
        <Menu label="Nový" title="Nový projekt">
          {(close) => (
            <>
              <button onClick={() => { if (!dirty || confirm('Neuložené zmeny sa stratia. Pokračovať?')) st().newProject(false, 'buildings'); close(); }}>Prázdny projekt – budovy</button>
              <button onClick={() => { if (!dirty || confirm('Neuložené zmeny sa stratia. Pokračovať?')) st().newProject(false, 'substation'); close(); }}>Prázdny projekt – elektrická stanica</button>
              <hr />
              <button onClick={() => { if (!dirty || confirm('Neuložené zmeny sa stratia. Pokračovať?')) st().newProject(true, 'buildings'); close(); }}>Ukážka – administratívna budova</button>
              <button onClick={() => { if (!dirty || confirm('Neuložené zmeny sa stratia. Pokračovať?')) st().newProject(true, 'substation'); close(); }}>Ukážka – elektrická stanica 110/22 kV</button>
            </>
          )}
        </Menu>
        <button onClick={() => set({ dialog: 'projects' })} title="Otvoriť, importovať, exportovať, kópia projektu">
          Otvoriť
        </button>
        <button onClick={() => st().save()} title="Uložiť projekt (Ctrl+S)">
          Uložiť{dirty ? ' •' : ''}
        </button>
      </div>
      <div className="tb-group mode-switch" title="Pracovný režim – oba režimy zdieľajú 3D prostredie, knižnicu, rezy aj export PDF">
        <button className={project.mode === 'buildings' ? 'on' : ''} onClick={() => project.mode !== 'buildings' && commit((p) => (p.mode = 'buildings'))}>
          Režim 1 – Budovy
        </button>
        <button className={project.mode === 'substation' ? 'on' : ''} onClick={() => project.mode !== 'substation' && commit((p) => (p.mode = 'substation'))}>
          Režim 2 – Elektrické stanice
        </button>
      </div>
      <div className="tb-group">
        <button disabled={!past} onClick={() => st().undo()} title="Späť (Ctrl+Z)">
          ↶ Späť
        </button>
        <button disabled={!future} onClick={() => st().redo()} title="Opakovať (Ctrl+Y)">
          ↷ Opakovať
        </button>
      </div>
      <div className="tb-group calc">
        <select
          value={project.calc.lpsClass}
          title="Trieda ochrany pred bleskom"
          onChange={(e) => commit((p) => (p.calc.lpsClass = e.target.value as LpsClass))}
        >
          {LPS_CLASSES.map((k) => (
            <option key={k} value={k}>
              LPS {k} (R = {project.standard.classes[k].sphereRadius} m)
            </option>
          ))}
        </select>
        {running ? (
          <button className="danger" onClick={cancelCalculation}>
            ■ Zrušiť výpočet
          </button>
        ) : (
          <button className="primary" onClick={runCalculation} title={`Výpočet metódou valivej gule, R = ${currentRadius(project)} m`}>
            ◉ Výpočet valivej gule
          </button>
        )}
      </div>
      <div className="tb-group">
        <button onClick={() => set({ rightTab: 'sections' })} title="Nástroj REZ">
          ✂ Rezy
        </button>
        <Menu label="3D pohľady">
          {(close) => (
            <>
              {(
                [
                  ['iso', 'Izometria'],
                  ['top', 'Zhora (pôdorys)'],
                  ['bottom', 'Zdola'],
                  ['front', 'Spredu'],
                  ['back', 'Zozadu'],
                  ['left', 'Zľava'],
                  ['right', 'Sprava'],
                  ['fit', 'Celý model'],
                ] as const
              ).map(([d, l]) => (
                <button key={d} onClick={() => { requestView(d); close(); }}>
                  {l}
                </button>
              ))}
              <hr />
              <button onClick={() => { set({ ortho: !ortho }); close(); }}>{ortho ? '✓ ' : ''}Kolmý (ortogonálny) pohľad</button>
              <button onClick={() => { st().setShow('grid', !st().show.grid); close(); }}>{st().show.grid ? '✓ ' : ''}Mriežka a osi</button>
              <button onClick={() => { st().setShow('labels', !st().show.labels); close(); }}>{st().show.labels ? '✓ ' : ''}Popisy tyčí</button>
            </>
          )}
        </Menu>
        <button className="accent" onClick={() => set({ dialog: 'pdf' })} title="Export technickej dokumentácie">
          ⎙ Export do PDF
        </button>
      </div>
      <div className="tb-right">
        <span className="proj-name" title={project.info.address}>
          {project.name}
        </span>
        <button onClick={() => set({ dialog: 'settings' })} title="Databáza noriem a výpočtových parametrov">
          Normy
        </button>
        <button onClick={() => set({ dialog: 'help' })} title="Pomocník">
          ?
        </button>
      </div>
    </header>
  );
}
