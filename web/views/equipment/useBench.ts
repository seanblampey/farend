// What is on the bench: the type being made, everything done to it so far, which group is in hand, and what is wrong with it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Template } from '../../../shared/schema.ts';
import { useSession } from '../../app/session.tsx';
import { problems, stillEmpty, type Problem } from './checks.ts';
import { drawable, groupOf, unchanged } from './draft.ts';
import { facingSide } from './glance.ts';
import type { Side } from './layout.ts';
import { begin, redo, step, undo, type Steps } from './steps.ts';
import { dropUnfinished, keepUnfinished, readUnfinished, type Unfinished } from './unfinished.ts';

export type Bench = {
  /** As it is typed, which may not make sense for a moment. */
  t: Template;
  /** The same thing, always able to be drawn. */
  shown: Template;
  /** What is worth saying now. An empty box is left in peace until someone tries to save. */
  problems: Problem[];
  /** The first thing that stops it being saved, or null when it is ready. Asking counts as trying. */
  tryToSave: () => Problem | null;
  /** The group in hand. */
  picked: string | null;
  pick: (id: string | null) => void;
  side: Side;
  turn: (side: Side) => void;
  /** Changes with the same `what` one after another are undone together. */
  change: (to: (t: Template) => Template, what?: string) => void;
  undo: (() => void) | null;
  redo: (() => void) | null;
  /** It differs from what it was started from. */
  touched: boolean;
  /** It was left unfinished before, and this is that. */
  resumed: boolean;
  startAgain: () => void;
  /** Undoes the last step, whichever that is when it is called. */
  goBack: () => void;
  /** Takes it off the bench for good, so it isn't offered again. */
  clear: () => void;
};

export function useBench(which: Pick<Unfinished, 'at' | 'id'>, fresh: () => Template): Bench {
  const { mode } = useSession().backend;
  const [origin] = useState(fresh);
  const [left] = useState(() => readUnfinished(mode).find((u) => u.at === which.at && u.id === which.id) ?? null);
  const [steps, setSteps] = useState<Steps<Template>>(() => begin(left?.t ?? origin));
  const [picked, setPicked] = useState<string | null>(null);
  const [facing, setFacing] = useState<Side>(() => facingSide(steps.now));
  const [tried, setTried] = useState(false);
  const t = steps.now;
  const last = useRef<Template | null>(null);
  const shown = useMemo(() => { last.current = drawable(t, last.current); return last.current; }, [t]);
  const found = useMemo(() => problems(t, picked), [t, picked]);
  const touched = useMemo(() => !unchanged(t, origin), [t, origin]);
  // Once it could be saved, a box emptied later is left in peace again.
  useEffect(() => { if (!found.some((p) => p.stops)) setTried(false); }, [found]);

  const change = useCallback((to: (t: Template) => Template, what?: string) => setSteps((s) => step(s, to(s.now), what)), []);
  const pick = useCallback((id: string | null) => setPicked(id), []);
  const side = groupOf(t, picked)?.face ?? facing;
  // Follows the group in hand, and stays where it was when that is put down.
  useEffect(() => setFacing(side), [side]);
  const turn = useCallback((to: Side) => { setPicked(null); setFacing(to); }, []);

  // Kept a moment after every change, and at once when leaving.
  const now = useRef({ t: shown, touched, done: false });
  now.current = { ...now.current, t: { ...shown, model: t.model, maker: t.maker, source: t.source }, touched };
  const keep = useCallback(() => {
    const { t: draft, touched: worth, done } = now.current;
    if (done) return;
    if (worth) keepUnfinished(mode, { at: which.at, id: which.id, t: draft });
    else dropUnfinished(mode, { at: which.at, id: which.id });
  }, [mode, which.at, which.id]);
  useEffect(() => { const timer = setTimeout(keep, 400); return () => clearTimeout(timer); }, [t, keep]);
  useEffect(() => { addEventListener('pagehide', keep); return () => { removeEventListener('pagehide', keep); keep(); }; }, [keep]);

  return {
    t, shown, picked: groupOf(t, picked) ? picked : null, pick, side, turn, change, touched, resumed: !!left,
    problems: tried ? found : found.filter((p) => !stillEmpty(t, p)),
    tryToSave: () => { setTried(true); return found.find((p) => p.stops) ?? null; },
    undo: steps.back.length ? () => setSteps(undo) : null, redo: steps.ahead.length ? () => setSteps(redo) : null,
    startAgain: () => { setPicked(null); setTried(false); change(() => origin); }, goBack: () => setSteps(undo),
    clear: useCallback(() => { now.current.done = true; dropUnfinished(mode, { at: which.at, id: which.id }); }, [mode, which.at, which.id]),
  };
}
