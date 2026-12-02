import { useMemo, useRef, useState } from 'react';
import { useStore, currentRadius } from '../../state/store';
import { Modal, Check, Row, NumInput } from '../common';
import {
  listStoredProjects,
  loadStoredProject,
  deleteStoredProject,
  parseProject,
  serializeProject,
  downloadText,
  safeFileName,
  duplicateProject,
} from '../../core/io/project';
import { loadStandardDb, saveStandardDb, validateStandard, DEFAULT_STANDARD, cloneStandard, LPS_CLASSES, type StandardParams } from '../../core/standards/db';
import { computeSection } from '../../core/section/section';
import { sectionDrawing } from '../../core/drawing/build';
import { drawingToSvg } from '../../core/drawing/render';
import { fitScale, STANDARD_SCALES } from '../../core/drawing/types';
import { exportPdf } from '../../pdf/export';
import { Legend } from '../panels/ResultsPanel';

export function ProjectsDialog() {
  const set = useStore((s) => s.set);
  const setProject = useStore((s) => s.setProject);
  const project = useStore((s) => s.project);
  const notify = useStore((s) => s.notify);
  const [list, setList] = useState(listStoredProjects());
  const fileRef = useRef<HTMLInputElement>(null);
  const close = () => set({ dialog: null });
  return (
    <Modal title="Projekty" onClose={close}>
      <div className="btn-row wrap">
        <button className="primary" onClick={() => fileRef.current?.click()}>
          Importovať zo súboru…
        </button>
        <button onClick={() => downloadText(`${safeFileName(project.name)}.lps.json`, serializeProject(project))}>Exportovať aktuálny projekt</button>
        <button
          onClick={() => {
            const c = duplicateProject(project);
            setProject(c);
            useStore.getState().save();
            setList(listStoredProjects());
            notify('Vytvorená kópia projektu.', 'ok');
          }}
        >
          Vytvoriť kópiu aktuálneho
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.lps.json,application/json"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const p = parseProject(await f.text());
              setProject(p);
              notify(`Projekt „${p.name}“ bol načítaný.`, 'ok');
              close();
            } catch (err) {
              notify(err instanceof Error ? err.message : 'Import zlyhal.', 'error');
            }
          }}
        />
      </div>
      <h4>Projekty uložené v prehliadači</h4>
      {list.length === 0 && <div className="muted">Žiadne uložené projekty.</div>}
      <table className="grid-table">
        <tbody>
          {list.map((x) => (
            <tr key={x.id} className={x.id === project.id ? 'sel' : ''}>
              <td>{x.name}</td>
              <td className="muted small">{new Date(x.modifiedAt).toLocaleString('sk')}</td>
              <td className="nowrap">
                <button
                  onClick={() => {
                    try {
                      const p = loadStoredProject(x.id);
                      if (p) {
                        setProject(p);
                        close();
                      }
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Načítanie zlyhalo.', 'error');
                    }
                  }}
                >
                  Otvoriť
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    if (!confirm(`Vymazať projekt „${x.name}“ z prehliadača?`)) return;
                    deleteStoredProject(x.id);
                    setList(listStoredProjects());
                  }}
                >
                  Vymazať
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">Projekty sa priebežne ukladajú do úložiska prehliadača. Na prenos medzi počítačmi a archiváciu použite export do súboru (.lps.json) – obsahuje celý model, rezy, nastavenia, knižnicu vlastných objektov aj výsledky výpočtu.</p>
    </Modal>
  );
}

export function SettingsDialog() {
  const set = useStore((s) => s.set);
  const notify = useStore((s) => s.notify);
  const commit = useStore((s) => s.commit);
  const [db, setDb] = useState<StandardParams>(loadStandardDb());
  const errs = validateStandard(db);
  const close = () => set({ dialog: null });
  return (
    <Modal
      title="Normová databáza"
      onClose={close}
      footer={
        <>
          <button onClick={() => setDb(cloneStandard(DEFAULT_STANDARD))}>Obnoviť predvolené</button>
          <button
            onClick={() => {
              const blob = JSON.stringify(db, null, 2);
              downloadText('normova-databaza.json', blob);
            }}
          >
            Exportovať
          </button>
          <span className="spacer" />
          <button onClick={close}>Zrušiť</button>
          <button
            className="primary"
            disabled={errs.length > 0}
            onClick={() => {
              saveStandardDb(db);
              commit((p) => (p.standard = cloneStandard(db)));
              notify('Normová databáza bola uložená a použitá v projekte.', 'ok');
              close();
            }}
          >
            Uložiť a použiť
          </button>
        </>
      }
    >
      <p className="hint">Výpočtové parametre sú uložené ako dáta – pri novom vydaní normy ich upravte tu. Každý výpočet si ukladá snímku použitých hodnôt a označenie vydania.</p>
      <Row label="Norma">
        <input className="text" value={db.id} onChange={(e) => setDb({ ...db, id: e.target.value })} />
      </Row>
      <Row label="Vydanie">
        <input className="text" value={db.edition} onChange={(e) => setDb({ ...db, edition: e.target.value })} />
      </Row>
      <Row label="Poznámka">
        <textarea className="text" rows={2} value={db.note} onChange={(e) => setDb({ ...db, note: e.target.value })} />
      </Row>
      <table className="grid-table">
        <thead>
          <tr>
            <th>Trieda LPS</th>
            <th>Polomer gule R [m]</th>
            <th>Oko mreže [m]</th>
            <th>Vzdialenosť zvodov [m]</th>
          </tr>
        </thead>
        <tbody>
          {LPS_CLASSES.map((k) => (
            <tr key={k}>
              <td>LPS {k}</td>
              {(['sphereRadius', 'meshSize', 'downConductorSpacing'] as const).map((f) => (
                <td key={f}>
                  <NumInput
                    kind="plain"
                    value={db.classes[k][f]}
                    min={0.1}
                    onChange={(v) => setDb({ ...db, classes: { ...db.classes, [k]: { ...db.classes[k], [f]: v } } })}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {errs.length > 0 && <div className="warn">{errs.join(' ')}</div>}
    </Modal>
  );
}

export function SectionDialog() {
  const set = useStore((s) => s.set);
  const project = useStore((s) => s.project);
  const id = useStore((s) => s.sectionDialogId);
  const s = project.sections.find((x) => x.id === id);
  const [showEval, setShowEval] = useState(true);
  const [zoom, setZoom] = useState(1);
  const close = () => set({ dialog: null });
  const data = useMemo(() => {
    if (!s) return null;
    const sd = computeSection(s, project.objects, project.lps, { radius: currentRadius(project), groundLevel: project.calc.groundLevel, result: project.result });
    const dr = sectionDrawing(sd, { showEval });
    const scale = s.pdfScale || fitScale(dr, 390, 225, 20);
    return { sd, dr, scale, ...drawingToSvg(dr, scale) };
  }, [s, project.objects, project.lps, project.result, project.calc, project.standard, showEval]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || !data) return null;
  const idx = project.sections.findIndex((x) => x.id === s.id);
  return (
    <Modal
      title={`${data.dr.title} – ${data.dr.subtitle ?? ''}`}
      onClose={close}
      wide
      footer={
        <>
          <button disabled={idx <= 0} onClick={() => set({ sectionDialogId: project.sections[idx - 1].id, activeSectionId: project.sections[idx - 1].id })}>
            ◀ Predchádzajúci
          </button>
          <button disabled={idx >= project.sections.length - 1} onClick={() => set({ sectionDialogId: project.sections[idx + 1].id, activeSectionId: project.sections[idx + 1].id })}>
            Nasledujúci ▶
          </button>
          <Check label="Body vyhodnotenia" checked={showEval} onChange={setShowEval} />
          <label className="small">
            Zväčšenie <input type="range" min={0.5} max={4} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          </label>
          <span className="spacer" />
          <span className="muted small">M 1:{data.scale} (A3)</span>
          <button
            onClick={() => {
              const blob = new Blob([data.svg], { type: 'image/svg+xml' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = `rez_${s.label}-${s.label}.svg`;
              a.click();
            }}
          >
            Uložiť SVG
          </button>
          <button className="primary" onClick={close}>
            Zavrieť
          </button>
        </>
      }
    >
      <div className="section-view">
        <div className="section-svg" style={{ width: `${zoom * 100}%` }} dangerouslySetInnerHTML={{ __html: data.svg }} />
      </div>
      <div className="section-info">
        <Legend />
        <span className="muted small">
          Prerezané objekty: {data.sd.cuts.map((c) => c.name).join(', ') || '—'} · prvky bleskozvodu: {data.sd.lps.length} · R = {data.sd.radius} m
        </span>
      </div>
    </Modal>
  );
}

export function PdfDialog() {
  const set = useStore((s) => s.set);
  const project = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const notify = useStore((s) => s.notify);
  const [busy, setBusy] = useState<string | null>(null);
  const inc = project.pdf.include;
  const close = () => !busy && set({ dialog: null });
  const toggle = (k: keyof typeof inc, v: boolean) => commit((p) => (p.pdf.include = { ...p.pdf.include, [k]: v }));
  const items: [keyof typeof inc, string][] = [
    ['report', 'Technická správa (údaje o stavbe, trieda LPS, R, nastavenia, normové podklady, výsledok)'],
    ['view3d', 'Celkový 3D pohľad na budovu'],
    ['viewLps', '3D pohľad na zachytávaciu sústavu'],
    ['viewSphere', 'Zobrazenie valivej gule'],
    ['viewResult', 'Farebné vyhodnotenie chránených a nechránených častí'],
    ['roofPlan', 'Pôdorys strechy (s kótami a stopami rezov)'],
    ['sections', 'Rezy'],
    ['places', 'Zoznam zistených nechránených miest'],
  ];
  return (
    <Modal
      title="Export technickej dokumentácie do PDF"
      onClose={close}
      footer={
        <>
          <span className="muted small">{busy ?? ''}</span>
          <span className="spacer" />
          <button onClick={close} disabled={!!busy}>
            Zrušiť
          </button>
          <button
            className="primary"
            disabled={!!busy}
            onClick={async () => {
              try {
                setBusy('Pripravujem…');
                const blob = await exportPdf(useStore.getState().project, (m) => setBusy(m));
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${safeFileName(project.name)}_bleskozvod.pdf`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 5000);
                notify('PDF dokumentácia bola vytvorená.', 'ok');
                setBusy(null);
                set({ dialog: null });
              } catch (e) {
                setBusy(null);
                notify(`Export PDF zlyhal: ${e instanceof Error ? e.message : e}`, 'error');
              }
            }}
          >
            Vytvoriť PDF
          </button>
        </>
      }
    >
      {!project.result && <div className="warn">Výpočet valivej gule ešte nebol vykonaný – dokumentácia nebude obsahovať vyhodnotenie.</div>}
      <Row label="Formát">
        <select value={project.pdf.paper} onChange={(e) => commit((p) => (p.pdf.paper = e.target.value as 'A3' | 'A4'))}>
          <option value="A3">A3 na šírku</option>
          <option value="A4">A4 na šírku</option>
        </select>
      </Row>
      <h4>Obsah dokumentácie</h4>
      {items.map(([k, l]) => (
        <Check key={k} label={l} checked={inc[k]} onChange={(v) => toggle(k, v)} />
      ))}
      <Row label="Mierka pôdorysu">
        <select value={project.pdf.roofPlanScale} onChange={(e) => commit((p) => (p.pdf.roofPlanScale = Number(e.target.value)))}>
          <option value={0}>automaticky</option>
          {STANDARD_SCALES.map((m) => (
            <option key={m} value={m}>
              1:{m}
            </option>
          ))}
        </select>
      </Row>
      {inc.sections && (
        <>
          <h4>Rezy v dokumentácii</h4>
          {project.sections.length === 0 && <div className="muted">Nie sú vytvorené žiadne rezy.</div>}
          {project.sections.map((s) => (
            <div key={s.id} className="pdf-sec">
              <Check
                label={`REZ ${s.label}-${s.label}`}
                checked={s.includeInPdf}
                onChange={(v) =>
                  commit((p) => {
                    const x = p.sections.find((q) => q.id === s.id);
                    if (x) x.includeInPdf = v;
                  })
                }
              />
              <select
                value={s.pdfScale}
                onChange={(e) =>
                  commit((p) => {
                    const x = p.sections.find((q) => q.id === s.id);
                    if (x) x.pdfScale = Number(e.target.value);
                  })
                }
              >
                <option value={0}>mierka automaticky</option>
                {STANDARD_SCALES.map((m) => (
                  <option key={m} value={m}>
                    1:{m}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </>
      )}
      <p className="hint">Výkresy sa kreslia vektorovo v štandardnej mierke (automaticky sa volí najväčšia mierka, pri ktorej sa výkres zmestí na list). Každý list má rámček, rohovú pečiatku s číslom výkresu a grafickú mierku.</p>
    </Modal>
  );
}

export function HelpDialog() {
  const set = useStore((s) => s.set);
  return (
    <Modal title="Pomocník" onClose={() => set({ dialog: null })}>
      <h4>Postup</h4>
      <ol>
        <li>Vytvorte model budovy z knižnice (vľavo) – zostavy, budovy, strechy, technológie. Rozmery a polohu upravte vpravo alebo manipulátorom v 3D.</li>
        <li>Navrhnite zachytávaciu sústavu: tyče (klik na povrch), vedenia (body trasy klikaním, dvojklik ukončí), obvodové vedenie, zvody a uzemnenie.</li>
        <li>Zvoľte triedu LPS a spustite <b>Výpočet valivej gule</b>. Červené plochy sú nechránené, oranžové majú malú rezervu.</li>
        <li>V karte Výsledky kliknite na miesto – zobrazí sa poloha gule, ktorá sa ho dotýka.</li>
        <li>Vytvorte rezy (X, Y, Z, šikmé) a zobrazte ich ako 2D technický pohľad.</li>
        <li>Exportujte dokumentáciu do PDF.</li>
      </ol>
      <h4>Ovládanie</h4>
      <ul>
        <li>Ľavé tlačidlo myši – otáčanie, pravé – posun, koliesko – priblíženie.</li>
        <li>Shift/Ctrl + klik – viacnásobný výber; W/E/R – posun / otočenie / rozmery manipulátorom.</li>
        <li>Ctrl+Z / Ctrl+Y – späť / opakovať; Ctrl+D – duplikovať; Delete – vymazať; F – priblížiť výber; Esc – zrušiť nástroj.</li>
        <li>Pri kreslení vedenia: Enter alebo dvojklik – dokončiť, Backspace – odobrať posledný bod.</li>
      </ul>
      <h4>Princíp výpočtu</h4>
      <p>
        Pre každý kontrolný bod povrchu program hľadá polohu stredu gule vo vzdialenosti R od bodu, pri ktorej guľa neprenikne do žiadneho objektu, zachytávača ani terénu.
        Ak taká poloha existuje (v rámci tolerancie), bod je zasiahnuteľný – nechránený. Vzdialenosti sa počítajú presne k trojuholníkom modelu a k valcom vodičov pomocou
        obalovej hierarchie; poloha gule sa hľadá hrubým prehľadaním smerov a lokálnym spresnením. Body s veľkou rezervou sú preukázané hornou hranicou vôle.
      </p>
    </Modal>
  );
}
