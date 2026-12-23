// Runs the steps of a scan one after another, and tells whoever is watching at a pace they can follow.
import { STAGES, type Stage, type StageId } from '../../shared/schema.ts';
import { clean } from '../names/text.ts';
import { checkStopped } from './timing.ts';

const PACE = 100; // ms

export type Ended = { note: string; skipped?: boolean };
export const skip = (note: string): Ended => ({ note, skipped: true });
/** Says how far a step has got, from 0 to 1. Called as often as you like. */
export type Move = (part: number, note: string) => void;

export type ProgressOptions = {
  onStages?: (stages: Stage[]) => void;
  /** A step went wrong. */
  onProblem?: (step: StageId, problem: unknown) => void;
  signal?: AbortSignal;
};
export type Progress = {
  /** Runs one step. When it goes wrong it is marked as failed, with `sorry` to say so, and the scan carries on. Only being stopped gets through. */
  step(id: StageId, sorry: string, work: (move: Move) => Promise<Ended>): Promise<void>;
  /** How things stand. */
  stages(): Stage[];
  /** Says nothing more. */
  close(): void;
};

export function trackProgress({ onStages, onProblem, signal }: ProgressOptions = {}): Progress {
  const all: Stage[] = STAGES.map((id) => ({ id, state: 'waiting', progress: 0, note: '' }));
  let timer: NodeJS.Timeout | undefined;
  const stages = (): Stage[] => all.map((s) => ({ ...s }));
  const say = (): void => { clearTimeout(timer); timer = undefined; onStages?.(stages()); };
  return {
    stages,
    async step(id, sorry, work) {
      checkStopped(signal);
      const stage = all.find((s) => s.id === id)!;
      const now = (state: Stage['state'], progress: number, note: string): void => { Object.assign(stage, { state, progress, note: clean(note, 200) }); };
      now('running', 0, '');
      say();
      try {
        const { note, skipped } = await work((part, text) => {
          if (stage.state !== 'running') return; // something that was still going when its step ended
          now('running', Math.max(stage.progress, Math.min(1, part || 0)), text); // never backwards
          timer ??= setTimeout(say, PACE);
        });
        checkStopped(signal);
        now(skipped ? 'skipped' : 'done', 1, note);
      } catch (e) {
        checkStopped(signal);
        onProblem?.(id, e);
        now('failed', stage.progress, sorry);
      }
      say();
    },
    close() { clearTimeout(timer); timer = undefined; },
  };
}
