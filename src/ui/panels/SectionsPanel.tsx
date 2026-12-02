import { useMemo } from 'react';
import { useStore } from '../../state/store';
import type { SectionDef, Vec3 } from '../../core/model/types';
import { addSection, sectionThroughSelected } from '../../state/actions';
import { sectionNormal } from '../../core/section/section';
import { projectBounds } from '../viewport/api';
import { NumInput, Row, Check, Group } from '../common';
import { STANDARD_SCALES } from '../../core/drawing/types';
import { sectionSubtitle } from '../../core/drawing/build';

const KIND_LABEL: Record<string, string> = { x: 'Zvislý X (rovina x = konšt.)', y: 'Zvislý Y (rovina y = konšt.)', z: 'Vodorovný Z', custom: 'Ľubovoľný (šikmý)' };

function SectionEditor({ s }: { s: SectionDef }) {
  const commit = useStore((st) => st.commit);
  const live = useStore((st) => st.live);
  const liveEnd = useStore((st) => st.liveEnd);
  const project = useStore((st) => st.project);
  const set = useStore((st) => st.set);
  const clip = useStore((st) => st.show.clip);
  const setShow = useStore((st) => st.setShow);
  const upd = (fn: (x: SectionDef) => void) =>
    commit((p) => {
      const x = p.sections.find((q) => q.id === s.id);
      if (x) fn(x);
    });
  const n = sectionNormal(s.azimuth, s.tilt);
  const offset = n[0] * s.origin[0] + n[1] * s.origin[1] + n[2] * s.origin[2];
  // rozsah posunu roviny – priemet obalu modelu do normály
  const range = useMemo(() => {
    const { min, max } = projectBounds(project);
    let lo = Infinity, hi = -Infinity;
    for (const x of [min[0], max[0]])
      for (const y of [min[1], max[1]])
        for (const z of [min[2], max[2]]) {
          const d = n[0] * x + n[1] * y + n[2] * z;
          lo = Math.min(lo, d);
          hi = Math.max(hi, d);
        }
    return [lo - 1, hi + 1];
  }, [project.objects, project.lps, s.azimuth, s.tilt]); // eslint-disable-line react-hooks/exhaustive-deps
  const moveTo = (d: number, isLive: boolean) => {
    const delta = d - offset;
    const fn = (p: typeof project) => {
      const x = p.sections.find((q) => q.id === s.id);
      if (x) x.origin = [x.origin[0] + n[0] * delta, x.origin[1] + n[1] * delta, x.origin[2] + n[2] * delta].map((v) => Math.round(v * 1000) / 1000) as Vec3;
    };
    if (isLive) live(fn);
    else commit(fn);
  };
  return (
    <>
      <Group title={`REZ ${s.label}-${s.label}`} actions={<span className="muted small">{sectionSubtitle(s)}</span>}>
        <Row label="Označenie">
          <input className="text short" value={s.label} maxLength={3} onChange={(e) => upd((x) => (x.label = e.target.value.toUpperCase()))} />
        </Row>
        <Row label="Popis rezu">
          <input className="text" value={s.name ?? ''} placeholder="napr. cez transformátor T1" onChange={(e) => upd((x) => (x.name = e.target.value))} />
        </Row>
        <Row label="Typ rezu">
          <select
            value={s.kind}
            onChange={(e) =>
              upd((x) => {
                x.kind = e.target.value as SectionDef['kind'];
                if (x.kind === 'x') {
                  x.azimuth = 0;
                  x.tilt = 0;
                } else if (x.kind === 'y') {
                  x.azimuth = -90;
                  x.tilt = 0;
                } else if (x.kind === 'z') {
                  x.azimuth = 0;
                  x.tilt = 90;
                }
              })
            }
          >
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </Row>
        <Row label={s.kind === 'z' ? 'Výška rezu' : 'Poloha roviny'} hint="Vzdialenosť roviny od počiatku v smere jej normály">
          <NumInput value={offset} onChange={(v) => moveTo(v, false)} />
        </Row>
        <input
          type="range"
          className="slider"
          min={range[0]}
          max={range[1]}
          step={0.05}
          value={offset}
          onChange={(e) => moveTo(Number(e.target.value), true)}
          onPointerUp={liveEnd}
          onKeyUp={liveEnd}
          title="Posúvanie rezovej roviny cez celý objekt"
        />
        {s.kind === 'custom' && (
          <>
            <Row label="Bod roviny">
              <span className="vec3">
                {[0, 1, 2].map((k) => (
                  <NumInput key={k} value={s.origin[k]} width={56} onChange={(v) => upd((x) => (x.origin = x.origin.map((q, i) => (i === k ? v : q)) as Vec3))} />
                ))}
              </span>
            </Row>
            <Row label="Azimut normály" hint="Uhol normály v pôdoryse od osi +X">
              <NumInput kind="deg" value={s.azimuth} onChange={(v) => upd((x) => (x.azimuth = v))} />
            </Row>
            <Row label="Sklon roviny" hint="0° = zvislý rez, 90° = vodorovný rez">
              <NumInput kind="deg" value={s.tilt} min={-90} max={90} onChange={(v) => upd((x) => (x.tilt = v))} />
            </Row>
          </>
        )}
        <div className="btn-row">
          <button
            onClick={() => upd((x) => {
              x.azimuth = ((x.azimuth + 180 + 180) % 360) - 180;
              if (x.kind === 'z') x.tilt = -x.tilt;
            })}
            title="Otočiť smer pohľadu"
          >
            ⇄ Smer pohľadu
          </button>
          <button className="primary" onClick={() => set({ sectionDialogId: s.id, dialog: 'section' })}>
            Zobraziť rez (2D)
          </button>
        </div>
      </Group>
      <Group title="Zobrazenie">
        <Row label="Hĺbka pohľadu za rezom">
          <NumInput value={s.viewDepth} min={0} onChange={(v) => upd((x) => (x.viewDepth = v))} />
        </Row>
        <Check label="Zobraziť obrysy za rovinou rezu" checked={s.showBeyond} onChange={(v) => upd((x) => (x.showBeyond = v))} />
        <Check label="Zobraziť valivú guľu v reze" checked={s.showSphere} onChange={(v) => upd((x) => (x.showSphere = v))} />
        <Check label="Orezať 3D model touto rovinou" checked={clip} onChange={(v) => setShow('clip', v)} />
        <Check label="Vložiť do PDF" checked={s.includeInPdf} onChange={(v) => upd((x) => (x.includeInPdf = v))} />
        <Row label="Mierka v PDF">
          <select value={s.pdfScale} onChange={(e) => upd((x) => (x.pdfScale = Number(e.target.value)))}>
            <option value={0}>automaticky</option>
            {STANDARD_SCALES.map((m) => (
              <option key={m} value={m}>
                1:{m}
              </option>
            ))}
          </select>
        </Row>
        <button
          className="danger"
          onClick={() => {
            commit((p) => (p.sections = p.sections.filter((x) => x.id !== s.id)));
            set({ activeSectionId: null });
          }}
        >
          Vymazať rez
        </button>
      </Group>
    </>
  );
}

export function SectionsPanel() {
  const sections = useStore((s) => s.project.sections);
  const active = useStore((s) => s.activeSectionId);
  const set = useStore((s) => s.set);
  const show = useStore((s) => s.show.sectionPlanes);
  const setShow = useStore((s) => s.setShow);
  const cur = sections.find((s) => s.id === active) ?? null;
  return (
    <div>
      <Group title="Nástroj REZ">
        <div className="btn-row wrap">
          <button onClick={() => addSection('x')}>+ Rez X</button>
          <button onClick={() => addSection('y')}>+ Rez Y</button>
          <button onClick={() => addSection('z')}>+ Rez Z</button>
          <button onClick={() => addSection('custom')}>+ Šikmý rez</button>
        </div>
        <div className="btn-row wrap">
          <button onClick={() => sectionThroughSelected('x')} title="Zvislý rez rovinou x cez stred označeného objektu (transformátor, pole, portál, stožiar, základ…)">
            + Rez X cez označený objekt
          </button>
          <button onClick={() => sectionThroughSelected('y')} title="Zvislý rez rovinou y cez stred označeného objektu">
            + Rez Y cez označený objekt
          </button>
        </div>
        <Check label="Zobraziť rezové roviny v 3D" checked={show} onChange={(v) => setShow('sectionPlanes', v)} />
        <div className="sec-list">
          {sections.length === 0 && <div className="muted">Zatiaľ nie je vytvorený žiadny rez.</div>}
          {sections.map((s) => (
            <div key={s.id} className={`sec-item ${s.id === active ? 'active' : ''}`} onClick={() => set({ activeSectionId: s.id })}>
              <b>
                {s.label}-{s.label}
              </b>
              <span className="muted small">{sectionSubtitle(s)}</span>
              <button
                className="icon small"
                title="Zobraziť rez"
                onClick={(e) => {
                  e.stopPropagation();
                  set({ activeSectionId: s.id, sectionDialogId: s.id, dialog: 'section' });
                }}
              >
                ⧉
              </button>
            </div>
          ))}
        </div>
      </Group>
      {cur && <SectionEditor s={cur} />}
    </div>
  );
}
