/**
 * Dedicated Web Worker for executing Pine Script indicators off the main thread.
 *
 * Receives batches of indicator jobs + OHLCV candles and returns the computed
 * `PineExecutionResult` map keyed by `instanceId`. ASTs are cached inside the
 * worker via `runtime.ts`'s bounded LRU parse cache.
 */

import { OHLCVCandle } from '../types/chart';
import { PineExecutionResult } from '../types/pine';
import { executePineScript } from '../pine/runtime';

export interface PineWorkerJob {
  instanceId: string;
  sourceCode: string;
  inputValues: Record<string, string | number | boolean>;
}

export interface PineWorkerRequest {
  requestId: number;
  jobs: PineWorkerJob[];
  candles: OHLCVCandle[];
}

export interface PineWorkerResponse {
  requestId: number;
  results: Record<string, PineExecutionResult>;
}

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<PineWorkerRequest>) => void) | null;
  postMessage: (msg: PineWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<PineWorkerRequest>) => {
  const { requestId, jobs, candles } = event.data;
  const results: Record<string, PineExecutionResult> = {};

  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    results[job.instanceId] = executePineScript(
      job.sourceCode,
      candles,
      job.inputValues
    );
  }

  workerScope.postMessage({ requestId, results });
};
