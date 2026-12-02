import { useStore, resultIsCurrent, currentRadius } from '../../state/store';
import { runCalculation } from '../../state/calc';
import { Check, Group, fmtNum } from '../common';
import { STATUS_LABEL } from '../../core/rsm/types';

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
  const focusPlace = useStore((s) => s.focusPlaceId);
  const set = useStore((s) => s.set);
  const focusOn = useStore((s) => s.focusOn);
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
              </tbody>
            </table>
          </Group>
          <Group title={`Zistené miesta (${res.places.length})`}>
            {res.places.length === 0 && <div className="ok pad">Nezistené žiadne nechránené miesta ani miesta na preverenie.</div>}
            <div className="places">
              {res.places.map((pl) => (
                <div
                  key={pl.id}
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
              ))}
            </div>
          </Group>
          <Group title="Vyhodnotenie podľa objektov">
            <table className="grid-table">
              <thead>
                <tr><th>Objekt</th><th>Bodov</th><th className="bad">N</th><th className="rev">P</th></tr>
              </thead>
              <tbody>
                {res.perObject.map((o) => (
                  <tr key={o.objectId}>
                    <td>{o.objectName}</td>
                    <td>{o.points}</td>
                    <td className={o.unprotected ? 'bad' : ''}>{o.unprotected}</td>
                    <td className={o.review ? 'rev' : ''}>{o.review}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
