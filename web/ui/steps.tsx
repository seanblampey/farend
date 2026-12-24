// Steps inside a window. Escape and going back lead to the step before, and only from the first one do they close the window.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { opensOver } from './back.ts';

/** The steps taken so far, and what is on show last. */
type Trail<T> = readonly T[];
/** A button that leads back to the step before is the same as going back. */
export const goTo = <T,>(trail: Trail<T>, next: T): Trail<T> => (next === trail.at(-1) ? trail : trail.length > 1 && trail.at(-2) === next ? trail.slice(0, -1) : [...trail, next]);
export const stepBack = <T,>(trail: Trail<T>): Trail<T> => (trail.length > 1 ? trail.slice(0, -1) : trail);

/** What a window shows when it is one thing after another. `onMove` is called with every step, forward or back. Goes with `<StepsBack>`. */
export function useSteps<T>(first: T, onMove?: () => void) {
  const [trail, setTrail] = useState<Trail<T>>([first]);
  const moved = useRef(onMove);
  moved.current = onMove;
  const go = useCallback((next: T) => { setTrail((t) => goTo(t, next)); moved.current?.(); }, []);
  const onBack = useCallback(() => { setTrail(stepBack); moved.current?.(); }, []);
  /** Starts again, as if somebody had come this way. */
  const start = useCallback((...steps: [T, ...T[]]) => setTrail(steps), []);
  return { at: trail.at(-1) as T, go, start, /** For `<StepsBack>`. */ before: { count: trail.length - 1, onBack } };
}

/** How to go back from each step in the window around it, the last one on top. The window reads it when somebody wants to go back. */
export const WindowSteps = createContext<(() => void)[]>([]);

/** Stands in a window, ahead of anything in there with steps of its own. `count` is how many steps came before the one on show. */
export function StepsBack({ count, onBack }: { count: number; onBack: () => void }) {
  const steps = useContext(WindowSteps);
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    const mine = Array.from({ length: count }, () => () => latest.current());
    steps.push(...mine);
    const places = mine.map((back) => opensOver(back));
    return () => { for (const back of mine) steps.splice(steps.indexOf(back), 1); for (const gone of places) gone(); };
  }, [steps, count]);
  return null;
}

/** Whether a form is no longer what it was when its window opened. */
export function useChanged(now: unknown): () => boolean {
  const [first] = useState(now);
  return () => JSON.stringify(now) !== JSON.stringify(first);
}
