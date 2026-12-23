// A pretend scan of the sample brewery, so people can see one without a network. STUB: being built.
import type { ScanReport, Stage } from '../schema.ts';

export type PlayOptions = {
  onStages: (stages: Stage[]) => void;
  onFound: (found: { key: string; label: string; total: number }) => void;
  signal?: AbortSignal;
  /** 1 is the normal pace (about 8 seconds). 0 finishes at once, for tests and reduced motion. */
  pace?: number;
  /** ISO time the scan starts. Defaults to now. */
  at?: string;
};
export async function playScan(_o: PlayOptions): Promise<ScanReport> { throw new Error('Not built yet'); }
