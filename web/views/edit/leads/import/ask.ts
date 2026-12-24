// Has a worker open and read spreadsheets. A browser that won't start one can still read them on the page, only less smoothly.
import type { PlanOptions } from '../../../../../shared/csv.ts';
import type { Site } from '../../../../../shared/schema.ts';
import { createReader, type Given, type Opened, type Reader } from './reader.ts';
import type { Reading } from './reading.ts';
import type { Why } from './sheet-file.ts';

type Read = { sheet: number; options: PlanOptions };
/** The site only goes along when it isn't the one from last time. */
export type Question = { n: number } & ({ given: Given } | (Read & { site?: Site }));
export type Answer = { n: number; is: Opened | Reading | { why: Why } };
/** The parts of a Worker that are used here. */
export type Helper = {
  postMessage: (q: Question) => void;
  terminate: () => void;
  onmessage: ((e: MessageEvent<Answer>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
};
export type Asker = Reader & { /** Gives up on whatever is being read, at once. */ stop: () => void };

const startWorker = (): Helper => new Worker(new URL('./reader.worker.ts', import.meta.url), { type: 'module' });

/** For one spreadsheet. A question gets no answer once a newer one has been asked. */
export function askReader(start: () => Helper = startWorker): Asker {
  const waiting = new Map<number, { ask: { given: Given } | (Read & { site: Site }); done: (is: never) => void }>();
  let last = 0;
  let stopped = false;
  let helper: Helper | null = null;
  // What the worker already has. The page starts over with the file when the worker gives up.
  let given: Given | null = null;
  let sent: Site | null = null;

  const answer = (n: number, is: Answer['is']): void => { const w = waiting.get(n); waiting.delete(n); if (!stopped) w?.done(is as never); };

  let here: Reader | null = null;
  let line = Promise.resolve();
  /** One thing after the other, the way a worker goes about it. */
  const readHere = (n: number): void => {
    line = line.then(async () => {
      await new Promise((go) => { setTimeout(go, 30); }); // so that the page can say what it is doing first
      const ask = waiting.get(n)?.ask;
      if (!ask) return;
      if (!here) { here = createReader(); if (given && !('given' in ask)) await here.open(given); }
      answer(n, await ('given' in ask ? here.open(ask.given) : here.read(ask.site, ask.sheet, ask.options)));
    });
  };

  try {
    helper = start();
    helper.onmessage = ({ data }) => answer(data.n, data.is);
    helper.onerror = () => { helper?.terminate(); helper = null; for (const n of waiting.keys()) readHere(n); };
  } catch { helper = null; }

  return {
    open: (g) => new Promise((done) => {
      given = g;
      waiting.set(++last, { ask: { given: g }, done });
      if (helper) helper.postMessage({ n: last, given: g }); else readHere(last);
    }),
    read: (site, sheet, options) => new Promise((done) => {
      for (const [n, { ask }] of waiting) if (!('given' in ask)) waiting.delete(n);
      waiting.set(++last, { ask: { site, sheet, options }, done });
      if (!helper) { readHere(last); return; }
      helper.postMessage({ n: last, sheet, options, ...(site !== sent && { site }) });
      sent = site;
    }),
    stop: () => { stopped = true; waiting.clear(); helper?.terminate(); },
  };
}
