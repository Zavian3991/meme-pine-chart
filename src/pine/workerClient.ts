/**
 * Main-thread client for offloading Pine Script execution to `pineWorker.ts`.
 *
 * - Reuses a single persistent Web Worker (keeping its AST parse cache warm).
 * - Coalesces rapid incoming requests so at most one request is in-flight and
 *   one latest request is queued (superseding stale intermediate requests).
 * - Falls back cleanly to synchronous `executePineScript` in environments
 *   without `Worker` (e.g. Vitest / SSR).
 */

import { OHLCVCandle } from '../types/chart';
import { PineExecutionResult } from '../types/pine';
import { executePineScript } from './runtime';
import type {
  PineWorkerJob,
  PineWorkerRequest,
  PineWorkerResponse,
} from '../workers/pineWorker';

export type { PineWorkerJob };

interface QueuedBatch {
  jobs: PineWorkerJob[];
  candles: OHLCVCandle[];
  resolvers: Array<(res: Record<string, PineExecutionResult>) => void>;
}

let workerInstance: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;
let inFlightId: number | null = null;
let inFlightResolvers: Array<(res: Record<string, PineExecutionResult>) => void> = [];
let queuedBatch: QueuedBatch | null = null;

function runSynchronously(
  jobs: PineWorkerJob[],
  candles: OHLCVCandle[]
): Record<string, PineExecutionResult> {
  const results: Record<string, PineExecutionResult> = {};
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    results[job.instanceId] = executePineScript(
      job.sourceCode,
      candles,
      job.inputValues
    );
  }
  return results;
}

function flushQueue(worker: Worker): void {
  if (inFlightId !== null || !queuedBatch) return;
  const batch = queuedBatch;
  queuedBatch = null;

  const requestId = nextRequestId++;
  inFlightId = requestId;
  inFlightResolvers = batch.resolvers;

  const payload: PineWorkerRequest = {
    requestId,
    jobs: batch.jobs,
    candles: batch.candles,
  };
  worker.postMessage(payload);
}

function getWorker(): Worker | null {
  if (workerUnavailable) return null;
  if (typeof Worker === 'undefined') {
    workerUnavailable = true;
    return null;
  }
  if (!workerInstance) {
    try {
      const w = new Worker(
        new URL('../workers/pineWorker.ts', import.meta.url),
        { type: 'module' }
      );
      w.onmessage = (event: MessageEvent<PineWorkerResponse>) => {
        const { requestId, results } = event.data;
        if (requestId === inFlightId) {
          const resolvers = inFlightResolvers;
          inFlightId = null;
          inFlightResolvers = [];
          for (const resolve of resolvers) {
            resolve(results);
          }
          flushQueue(w);
        }
      };
      w.onerror = () => {
        // Fall back to synchronous execution if worker fails to load/run
        workerUnavailable = true;
        workerInstance = null;
        inFlightId = null;
        inFlightResolvers = [];
        if (queuedBatch) {
          const batch = queuedBatch;
          queuedBatch = null;
          const res = runSynchronously(batch.jobs, batch.candles);
          for (const resolve of batch.resolvers) resolve(res);
        }
      };
      workerInstance = w;
    } catch {
      workerUnavailable = true;
      return null;
    }
  }
  return workerInstance;
}

/**
 * Execute a batch of Pine Script indicators in the background Web Worker.
 * Rapid calls while a batch is already in-flight are automatically coalesced
 * so stale intermediate work is never queued.
 */
export function runIndicatorsInWorker(
  jobs: PineWorkerJob[],
  candles: OHLCVCandle[]
): Promise<Record<string, PineExecutionResult>> {
  if (jobs.length === 0) {
    return Promise.resolve({});
  }

  const worker = getWorker();
  if (!worker) {
    return Promise.resolve(runSynchronously(jobs, candles));
  }

  return new Promise<Record<string, PineExecutionResult>>((resolve) => {
    if (queuedBatch) {
      // Supersede previously queued (not-yet-started) job with latest inputs/candles
      queuedBatch.jobs = jobs;
      queuedBatch.candles = candles;
      queuedBatch.resolvers.push(resolve);
    } else {
      queuedBatch = {
        jobs,
        candles,
        resolvers: [resolve],
      };
    }
    flushQueue(worker);
  });
}
