/// <reference lib="webworker" />
import { runRollingSphere, type RsmInput } from './engine';

/** Výpočet valivej gule v samostatnom vlákne (Web Worker), aby rozhranie zostalo plynulé. */
self.onmessage = (ev: MessageEvent<{ id: number; input: RsmInput }>) => {
  const { id, input } = ev.data;
  try {
    let last = 0;
    const result = runRollingSphere(input, (p) => {
      const now = Date.now();
      if (now - last > 120 || p.done === p.total) {
        last = now;
        (self as unknown as Worker).postMessage({ id, type: 'progress', progress: p });
      }
    });
    (self as unknown as Worker).postMessage({ id, type: 'done', result });
  } catch (e) {
    (self as unknown as Worker).postMessage({ id, type: 'error', error: e instanceof Error ? e.message : String(e) });
  }
};
