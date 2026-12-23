import type { Site } from '../../../../shared/schema.ts';
import { readSheet, type Reading } from './reading.ts';

/** Reads a sheet in the background. Aborting stops it at once. */
export function readInBackground(site: Site, text: string, signal: AbortSignal): Promise<Reading> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./reading.worker.ts', import.meta.url), { type: 'module' });
    const end = (finish: () => void) => { worker.terminate(); if (!signal.aborted) finish(); };
    signal.addEventListener('abort', () => worker.terminate(), { once: true });
    worker.onmessage = (e: MessageEvent<Reading>) => end(() => resolve(e.data));
    // A browser that won't start a worker can still read the sheet, only less smoothly.
    worker.onerror = () => end(() => { try { resolve(readSheet(site, text)); } catch (e) { reject(e); } });
    worker.postMessage({ site, text });
  });
}
