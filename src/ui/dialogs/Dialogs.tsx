import { Fragment, useMemo, useRef, useState } from 'react';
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
import {
  loadNormDb,
  saveNormDb,
  validateNorms,
  mergeNorms,
  cloneNorms,
  DEFAULT_NORMS,
  normIssues,
  MODULE_LABEL,
  VALIDITY_LABEL,
  type NormRecord,
  type NormValidity,
} from '../../core/standards/norms';
import { computeSection } from '../../core/section/section';
import { sectionDrawing } from '../../core/drawing/build';
import { drawingToSvg } from '../../core/drawing/render';
import { fitScale, STANDARD_SCALES } from '../../core/drawing/types';
import { exportPdf, pdfJobs } from '../../pdf/export';
import { Legend } from '../panels/ResultsPanel';
import { meshableFaces, meshPolylines, polylinesLength, newMeshDef } from '../../core/lps/mesh';
import { applyMesh, removeMesh, meshSizeFor } from '../../state/actions';
import type { MeshDef, LpsClass } from '../../core/model/types';
import { fmtNum } from '../common';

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

function NullNum({ value, onChange, width = 70 }: { value: number | null; onChange: (v: number | null) => void; width?: number }) {
  const [t, setT] = useState(value == null ? '' : String(value));
  return (
    <input
      className="text"
      style={{ width }}
      value={t}
      placeholder="—"
      onChange={(e) => setT(e.target.value)}
      onBlur={() => {
        const raw = t.replace(',', '.').trim();
        if (raw === '') return onChange(null);
        const v = Number(raw);
        if (Number.isFinite(v)) onChange(v);
        else setT(value == null ? '' : String(value));
      }}
    />
  );
}

function NormEditor({ r, onChange }: { r: NormRecord; onChange: (r: NormRecord) => void }) {
  const upd = (p: Partial<NormRecord>) => onChange({ ...r, ...p });
  const issues = normIssues(r);
  return (
    <>
      <Row label="Označenie">
        <input className="text" value={r.designation} onChange={(e) => upd({ designation: e.target.value })} />
      </Row>
      <Row label="Názov">
        <textarea className="text" rows={2} value={r.title} onChange={(e) => upd({ title: e.target.value })} />
      </Row>
      <Row label="Rok vydania (STN)">
        <input className="text" style={{ width: 110 }} value={r.year} placeholder="napr. 2022" onChange={(e) => upd({ year: e.target.value })} />
      </Row>
      <Row label="Platnosť">
        <select value={r.validity} onChange={(e) => upd({ validity: e.target.value as NormValidity })}>
          {(Object.keys(VALIDITY_LABEL) as NormValidity[]).map((k) => (
            <option key={k} value={k}>
              {VALIDITY_LABEL[k]}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Väzba na modul">
        <span className="ro">{MODULE_LABEL[r.module]}</span>
      </Row>
      <Row label="Rozsah použitia">
        <textarea className="text" rows={2} value={r.scope} onChange={(e) => upd({ scope: e.target.value })} />
      </Row>
      <h4>Zmeny a opravy</h4>
      <table className="grid-table">
        <thead>
          <tr><th>Označenie</th><th>Rok</th><th>Poznámka</th><th /></tr>
        </thead>
        <tbody>
          {r.amendments.map((a, i) => {
            const set = (p: Partial<typeof a>) => upd({ amendments: r.amendments.map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return (
              <tr key={i}>
                <td><input className="text short" value={a.designation} placeholder="/A1, /AC…" onChange={(e) => set({ designation: e.target.value })} /></td>
                <td><input className="text short" value={a.year} onChange={(e) => set({ year: e.target.value })} /></td>
                <td><input className="text" value={a.note} onChange={(e) => set({ note: e.target.value })} /></td>
                <td><button className="icon small" onClick={() => upd({ amendments: r.amendments.filter((_, j) => j !== i) })}>×</button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className="link" onClick={() => upd({ amendments: [...r.amendments, { designation: '', year: '', note: '' }] })}>+ pridať zmenu / opravu</button>
      {r.tables.map((t, ti) => {
        const setT = (p: Partial<typeof t>) => upd({ tables: r.tables.map((x, j) => (j === ti ? { ...x, ...p } : x)) });
        return (
          <div key={t.key}>
            <h4>{t.label}</h4>
            {t.note && <div className="hint">{t.note}</div>}
            <div className="table-scroll">
              <table className="grid-table">
                <thead>
                  <tr>
                    {t.columns.map((c) => (
                      <th key={c.key}>
                        {c.label}
                        {c.unit ? ` [${c.unit}]` : ''}
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((row, ri) => (
                    <tr key={ri}>
                      {t.columns.map((c) => (
                        <td key={c.key}>
                          <NullNum value={row[c.key] ?? null} onChange={(v) => setT({ rows: t.rows.map((x, j) => (j === ri ? { ...x, [c.key]: v } : x)), verified: false })} />
                        </td>
                      ))}
                      <td><button className="icon small" onClick={() => setT({ rows: t.rows.filter((_, j) => j !== ri), verified: false })}>×</button></td>
                    </tr>
                  ))}
                  {t.rows.length === 0 && (
                    <tr>
                      <td colSpan={t.columns.length + 1} className="muted">Tabuľka je prázdna – doplňte hodnoty z platného vydania normy alebo importujte databázu.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="btn-row wrap">
              <button className="link" onClick={() => setT({ rows: [...t.rows, Object.fromEntries(t.columns.map((c) => [c.key, null]))], verified: false })}>+ pridať riadok</button>
              <Row label="Zdroj (článok, tabuľka)">
                <input className="text" value={t.source} onChange={(e) => setT({ source: e.target.value })} />
              </Row>
            </div>
            <Check
              label="Hodnoty som overil podľa platného vydania normy"
              checked={t.verified}
              onChange={(v) => {
                if (v && !t.rows.length) return;
                setT({ verified: v });
              }}
            />
          </div>
        );
      })}
      {r.usesLpsClassTable && <div className="hint">Výpočtové parametre tejto normy sú v karte „Valivá guľa – triedy LPS“.</div>}
      <Row label="Poznámka">
        <textarea className="text" rows={2} value={r.note} onChange={(e) => upd({ note: e.target.value })} />
      </Row>
      {issues.length ? (
        <div className="norm-issues">
          Norma sa zatiaľ nepovažuje za overený podklad – modul „{MODULE_LABEL[r.module]}“ nevydá záver „vyhovuje“:
          <ul>
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="norm-ok">Podklad je úplný a overený.</div>
      )}
    </>
  );
}

export function SettingsDialog() {
  const set = useStore((s) => s.set);
  const notify = useStore((s) => s.notify);
  const commit = useStore((s) => s.commit);
  const [db, setDb] = useState<StandardParams>(loadStandardDb());
  const [norms, setNorms] = useState<NormRecord[]>(loadNormDb());
  const [tab, setTab] = useState<string>('rsm');
  const fileRef = useRef<HTMLInputElement>(null);
  const errs = [...validateStandard(db), ...validateNorms(norms)];
  const close = () => set({ dialog: null });
  const cur = norms.find((n) => n.id === tab);
  return (
    <Modal
      title="Databáza noriem"
      onClose={close}
      wide
      footer={
        <>
          <button
            onClick={() => {
              if (!confirm('Obnoviť predvolenú štruktúru databázy? Zadané hodnoty sa stratia.')) return;
              setDb(cloneStandard(DEFAULT_STANDARD));
              setNorms(cloneNorms(DEFAULT_NORMS));
            }}
          >
            Obnoviť predvolené
          </button>
          <button onClick={() => downloadText('databaza-noriem.json', JSON.stringify({ schema: 'valiva-gula/norm-db', version: 1, standard: db, norms }, null, 2))}>Exportovať</button>
          <button onClick={() => fileRef.current?.click()}>Importovať…</button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const raw = JSON.parse(await f.text());
                if (raw?.schema === 'valiva-gula/norm-db') {
                  if (raw.standard && !validateStandard(raw.standard).length) setDb(raw.standard);
                  setNorms(mergeNorms(raw.norms));
                } else if (raw?.classes && !validateStandard(raw).length) setDb(raw);
                else throw new Error('Súbor nie je databáza noriem aplikácie Valivá guľa.');
                notify('Databáza noriem bola načítaná – skontrolujte ju a uložte.', 'ok');
              } catch (err) {
                notify(err instanceof Error ? err.message : 'Import zlyhal.', 'error');
              }
            }}
          />
          <span className="spacer" />
          <button onClick={close}>Zrušiť</button>
          <button
            className="primary"
            disabled={errs.length > 0}
            onClick={() => {
              saveStandardDb(db);
              saveNormDb(norms);
              commit((p) => {
                p.standard = cloneStandard(db);
                p.norms = cloneNorms(norms);
              });
              notify('Databáza noriem bola uložená a použitá v projekte.', 'ok');
              close();
            }}
          >
            Uložiť a použiť
          </button>
        </>
      }
    >
      <p className="hint">
        Normové podklady sú uložené ako dáta – pri novom vydaní, zmene alebo oprave normy ich aktualizujte tu (alebo importujte), bez zásahu do programu. Program nedopĺňa normové hodnoty
        odhadom: kým podklad modulu nie je úplný a overený, modul nevydá záver „vyhovuje“. Každý výpočet si ukladá snímku použitých hodnôt.
      </p>
      <div className="norm-tabs">
        <button className={tab === 'rsm' ? 'on' : ''} onClick={() => setTab('rsm')}>
          Valivá guľa – triedy LPS
        </button>
        {norms.map((n) => (
          <button key={n.id} className={tab === n.id ? 'on' : ''} onClick={() => setTab(n.id)} title={n.title}>
            {n.designation}
            {normIssues(n).length ? ' ⚠' : ' ✓'}
          </button>
        ))}
      </div>
      {tab === 'rsm' && (
        <>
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
        </>
      )}
      {cur && <NormEditor key={cur.id} r={cur} onChange={(r) => setNorms(norms.map((x) => (x.id === r.id ? r : x)))} />}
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
  const st = project.mode === 'substation';
  const items: [keyof typeof inc, string][] = [
    ['report', st ? 'Technická správa (údaje o stanici, trieda LPS, R, rozsah posúdenia, normové podklady, výsledok)' : 'Technická správa (údaje o stavbe, trieda LPS, R, nastavenia, normové podklady, výsledok)'],
    ['view3d', st ? 'Celkový 3D pohľad na elektrickú stanicu' : 'Celkový 3D pohľad na budovu'],
    ['viewLps', st ? '3D pohľad na zachytávacie stožiare, laná a vedenia' : '3D pohľad na zachytávaciu sústavu'],
    ['viewSphere', 'Zobrazenie valivej gule'],
    ['viewResult', st ? 'Ochranné priestory – farebné vyhodnotenie zariadení' : 'Farebné vyhodnotenie chránených a nechránených častí'],
    ['roofPlan', st ? 'Situácia – pôdorys rozmiestnenia zariadení a zachytávacích stožiarov' : 'Pôdorys strechy (s kótami a stopami rezov)'],
    ['sections', st ? 'Rezy (zariadenia, polia, portály, stožiare, uzemnenie)' : 'Rezy'],
    ['equipment', st ? 'Zoznam zariadení a vyhodnotenie ochrany (nechránené zariadenia, navrhnuté stožiare)' : 'Zoznam objektov a vyhodnotenie ochrany'],
    ['places', 'Zoznam zistených nechránených miest'],
    ['norms', 'Použité normy a ich vydania'],
    ['defects', 'Zoznam zistených nedostatkov'],
  ];
  const jobs = pdfJobs(project);
  const exportJobs = async (only?: number[]) => {
    try {
      const list = only ? only.map((i) => [i]) : [undefined];
      for (const sel of list) {
        setBusy('Pripravujem…');
        const blob = await exportPdf(useStore.getState().project, (m) => setBusy(m), { only: sel });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const suffix = sel ? `_${(project.info.drawingPrefix || 'BL')}-${String(sel[0] + 1).padStart(2, '0')}_${safeFileName(jobs[sel[0]].title)}` : st ? '_elektricka_stanica' : '_bleskozvod';
        a.download = `${safeFileName(project.name)}${suffix}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        await new Promise((r) => setTimeout(r, 400));
      }
      notify(only && only.length > 1 ? `Vytvorených ${only.length} samostatných PDF.` : 'PDF dokumentácia bola vytvorená.', 'ok');
      setBusy(null);
      if (!only) set({ dialog: null });
    } catch (e) {
      setBusy(null);
      notify(`Export PDF zlyhal: ${e instanceof Error ? e.message : e}`, 'error');
    }
  };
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
          <button disabled={!!busy} onClick={() => exportJobs(jobs.map((_, i) => i))} title="Každý výkres / príloha do samostatného súboru PDF">
            Všetky výkresy samostatne
          </button>
          <button className="primary" disabled={!!busy} onClick={() => exportJobs()}>
            Vytvoriť kompletné PDF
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
      <h4>Výkresy a prílohy ({jobs.length})</h4>
      <table className="grid-table">
        <tbody>
          {jobs.map((j, i) => (
            <tr key={i}>
              <td className="nowrap">
                {project.info.drawingPrefix || 'BL'}-{String(i + 1).padStart(2, '0')}
              </td>
              <td>{j.title}</td>
              <td className="nowrap">
                <button className="link" disabled={!!busy} onClick={() => exportJobs([i])}>
                  Uložiť samostatne
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
      <h4>Mrežová sústava na strechu a steny</h4>
      <ul>
        <li>Nástroj <b>Mreža – kliknúť na plochu</b>: kliknutím na strechu alebo stenu objektu sa plocha pokryje mrežou s okom podľa triedy LPS; opakovaný klik ju odoberie. Susedné plochy (roh, okraj strechy) majú spoločný vodič.</li>
        <li><b>Mreža na označený objekt…</b>: výber plôch (strecha, šikmé plochy, jednotlivé steny, plášť valca), veľkosť oka a odsadenie.</li>
        <li>Plochy pokryté mrežou s okom podľa triedy LPS sa vo výpočte posúdia mrežovou metódou; hrany, rohy a prvky nad mrežou valivou guľou.</li>
        <li>Klik na vodič označí celú mrežu (úprava, prepočet, odstránenie); Alt + klik iba jeden vodič.</li>
      </ul>
      <h4>Režim 2 – Elektrické stanice</h4>
      <ol>
        <li>Prepnite režim v hornej lište. Model poskladajte z knižnice: stavebné objekty, VN/VVN zariadenia (fázy v smere osi X), zachytávacie stožiare; zostavy rozvodných polí majú ilustračné rozmery.</li>
        <li>Rozmiestnite stožiare, tyče a laná (označte postupne stožiare/portály a zvoľte „Lano medzi označenými…“).</li>
        <li>Spustite výpočet – v karte Výsledky je vyhodnotenie zariadení, najkritickejšie miesta a <b>návrh doplnenia stožiarov</b> (vždy len návrh na posúdenie).</li>
        <li>Rezy cez zariadenie vytvoríte vo vlastnostiach objektu alebo v karte Rezy. PDF má samostatnú šablónu pre stanice a výkresy možno exportovať aj jednotlivo.</li>
        <li>Kontrola elektrických vzdialeností (STN EN IEC 61936-1) a uzemnenia (STN EN 50522) vyžaduje overené normové podklady v databáze noriem – bez nich program záver „vyhovuje“ nevydá.</li>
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

export function MeshDialog() {
  const set = useStore((s) => s.set);
  const project = useStore((s) => s.project);
  const objectId = useStore((s) => s.meshObjectId);
  const drawOffset = useStore((s) => s.drawOffset);
  const notify = useStore((s) => s.notify);
  const obj = project.objects.find((o) => o.id === objectId);
  const existing = project.meshes.find((m) => m.objectId === objectId);
  const [def, setDef] = useState<MeshDef | null>(() =>
    obj ? (existing ? structuredClone(existing) : newMeshDef(obj, [], meshSizeFor(project, project.calc.lpsClass), drawOffset, project.calc.lpsClass)) : null,
  );
  const faces = useMemo(() => (obj ? meshableFaces(obj) : []), [obj]);
  const preview = useMemo(() => {
    if (!obj || !def || !def.faces.length) return { n: 0, L: 0 };
    const lines = meshPolylines(obj, def.faces, def.spacing, def.offset, project.calc.groundLevel);
    return { n: lines.length, L: polylinesLength(lines) };
  }, [obj, def, project.calc.groundLevel]);
  const close = () => set({ dialog: null });
  if (!obj || !def) return null;
  const upd = (p: Partial<MeshDef>) => setDef({ ...def, ...p });
  const pick = (pred: (g: string) => boolean) => upd({ faces: faces.filter((f) => pred(f.group)).map((f) => f.key) });
  const clsA = meshSizeFor(project, project.calc.lpsClass);
  return (
    <Modal
      title={`Mrežová sústava – ${obj.name}`}
      onClose={close}
      footer={
        <>
          {existing && (
            <button
              className="danger"
              onClick={() => {
                removeMesh(existing.id);
                notify('Mrežová sústava bola odstránená.', 'ok');
                close();
              }}
            >
              Odstrániť mrežu
            </button>
          )}
          <span className="spacer" />
          <button onClick={close}>Zrušiť</button>
          <button
            className="primary"
            disabled={!def.faces.length}
            onClick={() => {
              if (applyMesh(def)) {
                notify(`Mrežová sústava: ${preview.n} vodičov, spolu ${fmtNum(preview.L, 1)} m.`, 'ok');
                close();
              }
            }}
          >
            {existing ? 'Aktualizovať mrežu' : 'Vytvoriť mrežu'}
          </button>
        </>
      }
    >
      <p className="hint">Zvoľte plochy objektu – strechu, šikmé plochy aj jednotlivé steny. Spoločné hrany susedných plôch (rohy, okraj strechy) sa vytvoria iba raz. Mrežu na plochu môžete pridávať aj priamo v 3D nástrojom „Mreža – kliknúť na plochu“.</p>
      <div className="btn-row wrap">
        <button onClick={() => pick((g) => g !== 'wall')}>Strecha</button>
        <button onClick={() => pick((g) => g === 'wall')}>Všetky steny</button>
        <button onClick={() => pick(() => true)}>Strecha + steny</button>
        <button onClick={() => upd({ faces: [] })}>Nič</button>
      </div>
      <div className="face-list">
        {faces.map((f) => (
          <Fragment key={f.key}>
            <Check
              label={f.label}
              checked={def.faces.includes(f.key)}
              onChange={(v) => upd({ faces: v ? [...def.faces, f.key] : def.faces.filter((k) => k !== f.key) })}
            />
            <span className="muted small">{fmtNum(f.area, 1)} m²</span>
          </Fragment>
        ))}
      </div>
      <Row label="Veľkosť oka">
        <span className="pair">
          <select
            value={def.lpsClass ?? 'custom'}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'custom') upd({ lpsClass: null });
              else upd({ lpsClass: v as LpsClass, spacing: meshSizeFor(project, v as LpsClass) });
            }}
          >
            {LPS_CLASSES.map((k) => (
              <option key={k} value={k}>
                podľa LPS {k} – {project.standard.classes[k].meshSize} m
              </option>
            ))}
            <option value="custom">zadať ručne</option>
          </select>
          {def.lpsClass == null && <NumInput value={def.spacing} min={0.2} onChange={(v) => upd({ spacing: v })} />}
        </span>
      </Row>
      <Row label="Odsadenie od povrchu">
        <NumInput value={def.offset} min={0} onChange={(v) => upd({ offset: v })} />
      </Row>
      <Row label="Názov">
        <input className="text" value={def.name} onChange={(e) => upd({ name: e.target.value })} />
      </Row>
      <div className="muted small">
        Náhľad: {preview.n} vodičov, spolu {fmtNum(preview.L, 1)} m.
      </div>
      {def.spacing > clsA + 1e-9 ? (
        <div className="warn">
          Oko {def.spacing} m je väčšie ako {clsA} m pre aktuálnu triedu LPS {project.calc.lpsClass} – plochy sa nebudú považovať za chránené mrežovou metódou a posúdia sa valivou guľou.
        </div>
      ) : (
        <div className="hint">Plochy pokryté touto mrežou sa vo výpočte posúdia mrežovou metódou (oko ≤ {clsA} m pre LPS {project.calc.lpsClass}); hrany, rohy a prvky nad mrežou valivou guľou.</div>
      )}
    </Modal>
  );
}
