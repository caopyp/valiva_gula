import { useState } from 'react';
import { useStore, resultIsCurrent, currentRadius } from '../../state/store';
import { runCalculation } from '../../state/calc';
import { Check, Group, fmtNum, NumInput, Row } from '../common';
import { STATUS_LABEL, type UnprotectedPlace, type RsmResult } from '../../core/rsm/types';
import { kindLabel } from '../../core/model/catalog';
import { objectAabb } from '../../core/geometry/objects';
import { proposeMasts, DEFAULT_PROPOSAL_SETTINGS, type MastProposalSettings } from '../../core/rsm/suggest';
import { insertProposedMasts } from '../../state/actions';

/** Najkritickejšie nechránené miesta – podľa odhadu zasiahnuteľnej plochy, potom výšky. */
export function criticalPlaces(res: RsmResult, n = 5): UnprotectedPlace[] {
  const s = res.settings.sampleSpacing;
  const score = (p: UnprotectedPlace) => p.area + p.edgeLength * s + p.count * s * s * 0.05;
  return res.places
    .filter((p) => p.status === 2)
    .slice()
    .sort((a, b) => score(b) - score(a) || b.max[2] - a.max[2])
    .slice(0, n);
}

function PlaceRow({ pl }: { pl: UnprotectedPlace }) {
  const focusPlace = useStore((s) => s.focusPlaceId);
  const set = useStore((s) => s.set);
  const focusOn = useStore((s) => s.focusOn);
  return (
    <div
      className={`place ${pl.status === 2 ? 'bad' : 'rev'} ${focusPlace === pl.id ? 'active' : ''}`}
      onClick={() => {
        set({ focusPlaceId: focusPlace === pl.id ? null : pl.id });
        const ext = Math.hypot(pl.max[0] - pl.min[0], pl.max[1] - pl.min[1], pl.max[2] - pl.min[2]);
        focusOn(pl.centroid, Math.max(3, ext * 0.8 + 2));
      }}
    >
      <b>{pl.id}</b>
      <span>
        {pl.objectName} – {pl.location}
      </span>
      <span className="muted small">
        {STATUS_LABEL[pl.status]}, {pl.count} b., {pl.area > 0 ? `${fmtNum(pl.area, 2)} m²` : pl.edgeLength > 0 ? `hrana ${fmtNum(pl.edgeLength, 2)} m` : 'bod'}, výška {fmtNum(pl.max[2], 2)} m
        {pl.status === 1 ? `, rezerva ${fmtNum(pl.worstDepth, 3)} m` : ''}
      </span>
    </div>
  );
}

function EquipmentTable({ res }: { res: RsmResult }) {
  const project = useStore((s) => s.project);
  const select = useStore((s) => s.select);
  const focusOn = useStore((s) => s.focusOn);
  const station = project.mode === 'substation';
  const rows = res.perObject
    .map((o) => ({ ...o, obj: project.objects.find((x) => x.id === o.objectId) }))
    .sort((a, b) => b.unprotected - a.unprotected || b.review - a.review || a.objectName.localeCompare(b.objectName, 'sk'));
  const nBad = rows.filter((r) => r.unprotected > 0).length;
  const nRev = rows.filter((r) => !r.unprotected && r.review > 0).length;
  return (
    <Group title={station ? 'Vyhodnotenie zariadení' : 'Vyhodnotenie podľa objektov'}>
      <div className="small">
        {station ? 'Nedostatočne chránené zariadenia' : 'Nechránené objekty'}: <b className={nBad ? 'bad' : 'ok'}>{nBad}</b> z {rows.length}
        {nRev ? <>, na preverenie <b className="rev">{nRev}</b></> : null}
      </div>
      <table className="grid-table">
        <thead>
          <tr><th>{station ? 'Zariadenie' : 'Objekt'}</th><th>Stav</th><th className="bad">N</th><th className="rev">P</th></tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const st = o.unprotected ? 'nechránené' : o.review ? 'preveriť' : 'chránené';
            return (
              <tr
                key={o.objectId}
                className="clickable"
                title={o.obj ? `${kindLabel(o.obj.kind)} – kliknutím označiť a priblížiť` : undefined}
                onClick={() => {
                  if (!o.obj) return;
                  select([o.obj.id]);
                  const b = objectAabb(o.obj);
                  const c: [number, number, number] = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
                  focusOn(c, Math.max(4, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) * 0.9 + 2));
                  useStore.setState({ rightTab: 'results' });
                }}
              >
                <td>{o.objectName}</td>
                <td className={o.unprotected ? 'st-bad' : o.review ? 'st-rev' : 'st-ok'}>{st}</td>
                <td className={o.unprotected ? 'bad' : ''}>{o.unprotected}</td>
                <td className={o.review ? 'rev' : ''}>{o.review}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Group>
  );
}

function ProposalGroup({ res, current }: { res: RsmResult; current: boolean }) {
  const project = useStore((s) => s.project);
  const proposal = useStore((s) => s.proposal);
  const set = useStore((s) => s.set);
  const notify = useStore((s) => s.notify);
  const [cfg, setCfg] = useState<MastProposalSettings>(() => {
    const top = Math.max(0, ...project.objects.filter((o) => o.protect && !o.naturalAirTermination).map((o) => objectAabb(o).max[2]));
    return { ...DEFAULT_PROPOSAL_SETTINGS, mastHeight: Math.min(res.radius, Math.max(10, Math.ceil((top + 10) / 5) * 5)) };
  });
  const nBad = res.stats.nUnprotected + (cfg.includeReview ? res.stats.nReview : 0);
  return (
    <Group title="Návrh doplnenia zachytávacích stožiarov">
      <div className="hint">Program navrhne polohy samostatne stojacich stožiarov pre nechránené body. Výsledok je <b>návrh na posúdenie</b>, nie automaticky schválené normové riešenie.</div>
      <Row label="Výška stožiara (hrot)">
        <NumInput value={cfg.mastHeight} min={2} max={200} onChange={(v) => setCfg({ ...cfg, mastHeight: v })} />
      </Row>
      <Row label="Najviac stožiarov">
        <NumInput kind="count" value={cfg.maxMasts} min={1} max={30} onChange={(v) => setCfg({ ...cfg, maxMasts: v })} />
      </Row>
      <Row label="Odstup päty od objektov" hint="Najmenšia vodorovná vzdialenosť od pôdorysu zariadení a konštrukcií">
        <NumInput value={cfg.clearance} min={0} max={50} onChange={(v) => setCfg({ ...cfg, clearance: v })} />
      </Row>
      <Check label="Zahrnúť aj body na preverenie" checked={cfg.includeReview} onChange={(v) => setCfg({ ...cfg, includeReview: v })} />
      <div className="btn-row">
        <button
          disabled={!current || nBad === 0}
          title={!current ? 'Najprv prepočítajte výpočet – výsledok nie je aktuálny' : undefined}
          onClick={() => {
            const pr = proposeMasts(project.objects, project.calc, res, cfg);
            set({ proposal: pr });
            if (!pr.masts.length) notify('Pre zadané parametre sa nenašla vhodná poloha stožiara.', 'error');
          }}
        >
          Navrhnúť polohy
        </button>
        {proposal && <button onClick={() => set({ proposal: null })}>Zahodiť návrh</button>}
      </div>
      {proposal && proposal.resultId === res.id && (
        <div className="proposal">
          <span className="badge-prop">NÁVRH NA POSÚDENIE</span>
          <div className="small">
            Pokrytých {proposal.coveredPoints} z {proposal.targetPoints} nechránených bodov
            {proposal.tooHigh ? `; ${proposal.tooHigh} bodov je vyšších ako ochranný priestor stožiara ${proposal.settings.mastHeight} m` : ''}.
          </div>
          <table className="grid-table">
            <thead>
              <tr><th>Stožiar</th><th>Päta x; y [m]</th><th>Výška</th><th>Pokrýva b.</th></tr>
            </thead>
            <tbody>
              {proposal.masts.map((m, i) => (
                <tr key={i}>
                  <td>NS{i + 1}</td>
                  <td>{fmtNum(m.base[0], 2)}; {fmtNum(m.base[1], 2)}</td>
                  <td>{m.height} m</td>
                  <td>{m.covers}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="assump">
            {proposal.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
          {proposal.masts.length > 0 && (
            <button className="primary" onClick={insertProposedMasts}>
              Vložiť do modelu (vrstva „Návrh na posúdenie“)
            </button>
          )}
        </div>
      )}
    </Group>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span><i style={{ background: '#2e9e44' }} /> chránené</span>
      <span><i style={{ background: '#e02424' }} /> nechránené</span>
      <span><i style={{ background: '#f28c00' }} /> na preverenie</span>
      <span><i style={{ background: '#1f6fd1' }} /> valivá guľa</span>
      <span><i style={{ background: '#e6c200' }} /> zachytávacie prvky</span>
    </div>
  );
}

export function ResultsPanel() {
  const project = useStore((s) => s.project);
  const res = project.result;
  const show = useStore((s) => s.show);
  const setShow = useStore((s) => s.setShow);
  const set = useStore((s) => s.set);
  const anim = useStore((s) => s.animation);
  const running = useStore((s) => s.calc.running);
  const current = resultIsCurrent(project);

  return (
    <div>
      <Group title="Výpočet metódou valivej gule">
        <div className="calc-head">
          <div>
            Trieda LPS <b>{project.calc.lpsClass}</b>, polomer <b>R = {currentRadius(project)} m</b>
          </div>
          <button className="primary" disabled={running} onClick={runCalculation}>
            {running ? 'Počíta sa…' : res ? 'Prepočítať' : 'Spustiť výpočet'}
          </button>
        </div>
        {res && !current && <div className="warn">Model alebo nastavenia sa od výpočtu zmenili – výsledok nie je aktuálny.</div>}
        <Legend />
        <Check label="Zobraziť farebné vyhodnotenie" checked={show.results} onChange={(v) => setShow('results', v)} />
        <Check label="Zobraziť aj chránené (zelené) body" checked={show.protectedPts} onChange={(v) => setShow('protectedPts', v)} />
        <Check label="Zobraziť valivú guľu pri vybranom mieste" checked={show.spheres} onChange={(v) => setShow('spheres', v)} />
      </Group>

      <Group title="Animácia valivej gule">
        <div className="btn-row">
          <button className={anim.playing ? 'on' : ''} onClick={() => set({ animation: { ...anim, playing: !anim.playing } })}>
            {anim.playing ? '■ Zastaviť' : '▶ Spustiť animáciu'}
          </button>
          <label className="small">
            Rýchlosť{' '}
            <input type="range" min={0.2} max={5} step={0.1} value={anim.speed} onChange={(e) => set({ animation: { ...anim, speed: Number(e.target.value) } })} />
          </label>
        </div>
        <div className="hint">Guľa sa valí ponad celú stavbu v rovnobežných prechodoch; v každom kroku klesá do prvého dotyku s terénom, stavbou alebo zachytávačom.</div>
      </Group>

      {!res && <div className="muted pad">Výsledok zatiaľ nie je k dispozícii. Spustite výpočet.</div>}
      {res && (
        <>
          <Group title="Súhrn">
            <table className="kv">
              <tbody>
                <tr><td>Kontrolných bodov</td><td>{res.stats.nPoints}</td></tr>
                <tr><td>Chránené</td><td className="ok">{res.stats.nProtected}</td></tr>
                <tr><td>Na preverenie</td><td className="rev">{res.stats.nReview}</td></tr>
                <tr><td>Nechránené</td><td className="bad">{res.stats.nUnprotected}</td></tr>
                <tr><td>Vyhodnotená plocha</td><td>{fmtNum(res.stats.areaTotal, 1)} m²</td></tr>
                <tr><td>Nechránená plocha</td><td className="bad">{fmtNum(res.stats.areaUnprotected, 2)} m²</td></tr>
                <tr><td>Plocha na preverenie</td><td className="rev">{fmtNum(res.stats.areaReview, 2)} m²</td></tr>
                {res.stats.nMesh ? <tr><td>Chránené mrežovou metódou</td><td className="ok">{res.stats.nMesh} b.</td></tr> : null}
              </tbody>
            </table>
          </Group>
          {criticalPlaces(res).length > 0 && (
            <Group title="Najkritickejšie miesta">
              <div className="places">
                {criticalPlaces(res).map((pl) => (
                  <PlaceRow key={pl.id} pl={pl} />
                ))}
              </div>
            </Group>
          )}
          <EquipmentTable res={res} />
          {res.stats.nUnprotected + res.stats.nReview > 0 && <ProposalGroup res={res} current={current} />}
          <Group title={`Zistené miesta (${res.places.length})`}>
            {res.places.length === 0 && <div className="ok pad">Nezistené žiadne nechránené miesta ani miesta na preverenie.</div>}
            <div className="places">
              {res.places.map((pl) => (
                <PlaceRow key={pl.id} pl={pl} />
              ))}
            </div>
          </Group>
          <Group title="Výpočtové údaje (spätná dohľadateľnosť)">
            <table className="kv small">
              <tbody>
                <tr><td>Norma</td><td>{res.standardId}</td></tr>
                <tr><td>Vydanie</td><td>{res.standardEdition}</td></tr>
                <tr><td>Trieda LPS / R</td><td>{res.lpsClass} / {res.radius} m</td></tr>
                <tr><td>Rozostup bodov</td><td>{res.settings.sampleSpacing} m</td></tr>
                <tr><td>Tolerancia</td><td>{res.settings.tolerance} m</td></tr>
                <tr><td>Pásmo preverenia</td><td>{res.settings.reviewBand} m</td></tr>
                <tr><td>Smerov na bod</td><td>{res.settings.directionSamples}</td></tr>
                <tr><td>Zvislé steny</td><td>{res.settings.evaluateWalls ? 'vyhodnocované' : 'nevyhodnocované'}</td></tr>
                <tr><td>Čas výpočtu</td><td>{fmtNum(res.stats.durationMs / 1000, 1)} s ({res.stats.distanceQueries.toLocaleString('sk')} dotazov)</td></tr>
                <tr><td>Vypočítané</td><td>{new Date(res.createdAt).toLocaleString('sk')}</td></tr>
                <tr><td>Verzia programu</td><td>{res.appVersion}</td></tr>
                <tr><td>Odtlačok vstupov</td><td><code>{res.inputHash}</code></td></tr>
              </tbody>
            </table>
            <details>
              <summary>Predpoklady výpočtu</summary>
              <ul className="assump">
                {res.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </details>
          </Group>
        </>
      )}
    </div>
  );
}
