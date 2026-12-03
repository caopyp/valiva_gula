import { useStore } from './store';
import type { RsmResult, RsmProgress } from '../core/rsm/types';
import type { RsmInput } from '../core/rsm/engine';

let worker: Worker | null = null;
let jobId = 0;

/** Spustí výpočet valivej gule vo Web Workeri. */
export function runCalculation() {
  const st = useStore.getState();
  if (st.calc.running) return;
  const p = st.project;
  if (!p.objects.some((o) => o.protect && !o.naturalAirTermination)) {
    st.notify('V modeli nie je žiadny objekt na vyhodnotenie.', 'error');
    return;
  }
  const input: RsmInput = { objects: p.objects, lps: p.lps, calc: p.calc, standard: p.standard, meshes: p.meshes };
  const id = ++jobId;
  if (!worker) worker = new Worker(new URL('../core/rsm/worker.ts', import.meta.url), { type: 'module' });
  useStore.setState({ calc: { running: true, progress: { phase: 'príprava', done: 0, total: 1 }, error: null } });
  worker.onmessage = (ev: MessageEvent<{ id: number; type: string; progress?: RsmProgress; result?: RsmResult; error?: string }>) => {
    const m = ev.data;
    if (m.id !== jobId) return;
    if (m.type === 'progress') useStore.setState({ calc: { running: true, progress: m.progress!, error: null } });
    else if (m.type === 'done') {
      useStore.setState({ calc: { running: false, progress: null, error: null }, focusPlaceId: null, rightTab: 'results' });
      useStore.getState().setResult(m.result!);
      useStore.getState().setShow('results', true);
      const r = m.result!;
      const n = r.places.filter((pl) => pl.status === 2).length;
      useStore.getState().notify(
        n ? `Výpočet ukončený: ${n} nechránených miest.` : 'Výpočet ukončený: nezistené žiadne nechránené miesta.',
        n ? 'error' : 'ok',
      );
    } else if (m.type === 'error') {
      useStore.setState({ calc: { running: false, progress: null, error: m.error ?? 'Chyba výpočtu' } });
      useStore.getState().notify(`Chyba výpočtu: ${m.error}`, 'error');
    }
  };
  worker.onerror = (e) => {
    useStore.setState({ calc: { running: false, progress: null, error: e.message } });
    useStore.getState().notify(`Chyba výpočtu: ${e.message}`, 'error');
    worker?.terminate();
    worker = null;
  };
  worker.postMessage({ id, input });
}

export function cancelCalculation() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  jobId++;
  useStore.setState({ calc: { running: false, progress: null, error: null } });
  useStore.getState().notify('Výpočet bol zrušený.');
}
