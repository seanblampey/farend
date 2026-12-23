// What stays in reach while someone works: which side they are on, what is wrong, undo, save, and the drawing itself.
import { Redo2, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { keyText } from '../../app/keys.ts';
import { useWide } from '../../app/wide.ts';
import { Button, IconButton, Segments } from '../../ui/index.ts';
import s from './bench.module.css';
import { Board } from './Board.tsx';
import { callIt, type Problem } from './checks.ts';
import { groupOf } from './draft.ts';
import { Gear } from './Gear.tsx';
import { spans } from './layout.ts';
import { passOn } from './passOn.ts';
import type { Bench } from './useBench.ts';

type WorktopProps = { bench: Bench; busy: boolean; onSave: () => void; onOpen: (id: string, byKey: boolean) => void; onFix: (p: Problem) => void };

export function Worktop({ bench, busy, onSave, onOpen, onFix }: WorktopProps) {
  const root = useRef<HTMLElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const away = useAway(surface);
  const wide = useWide();
  // Tells everything below how much of the screen this takes, so nothing scrolls to a stop underneath it.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const watch = new ResizeObserver(() => el.parentElement?.style.setProperty('--bench', `${el.offsetHeight}px`));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const words = <Words bench={bench} onFix={onFix} />;
  const step = (e: MouseEvent<HTMLElement>, go: (() => void) | null) => {
    const row = e.currentTarget.parentElement;
    go?.();
    passOn(e.currentTarget, () => row?.querySelector<HTMLElement>('button:not(:disabled)'));
  };
  return (
    <section ref={root} className={s.bench} aria-label="The bench">
      <div className={s.bar}>
        <Segments label="Side to work on" value={bench.side} onChange={bench.turn} options={[{ value: 'front', label: 'Front' }, { value: 'rear', label: 'Back' }]} />
        <div className={s.besideIt}>{words}</div>
        <div className={s.do}>
          <IconButton icon={<Undo2 size={18} />} label="Undo" keys={keyText('mod+z')} disabled={!bench.undo} onClick={(e) => step(e, bench.undo)} />
          <IconButton icon={<Redo2 size={18} />} label="Redo" keys={keyText('mod+shift+z')} disabled={!bench.redo} onClick={(e) => step(e, bench.redo)} />
          <Button look="main" busy={busy} onClick={onSave}>Save</Button>
        </div>
        {!wide && <Mini bench={bench} on={away} />}
      </div>
      <div ref={surface} className={s.surface}>
        <Board bench={bench} onOpen={onOpen} />
        <div className={s.underIt}>{words}</div>
      </div>
    </section>
  );
}

/** What is wrong, with the button that puts it right. When nothing is, where the group in hand sits. */
function Words({ bench, onFix }: { bench: Bench; onFix: (p: Problem) => void }) {
  const { problems, picked, shown: t, side } = bench;
  const p = problems.find((x) => x.stops) ?? problems.find((x) => x.group && x.group === picked) ?? problems[0];
  let plain: ReactNode = null;
  if (!p) {
    const g = groupOf(t, picked);
    const at = g && spans(t, g.face).find((x) => x.g === g)?.from;
    if (g && at != null) plain = <><b>{callIt(g).replace(/^./, (c) => c.toUpperCase())}</b> {g.count === 1 ? 'starts' : 'start'} {Math.round(at)} mm from the left edge</>;
    else if (!t.groups.length) plain = 'No ports yet. Add some below.';
    else if (t.groups.some((x) => x.face === side)) plain = 'Pull a group of ports sideways to place it, or press it to change it.';
    else plain = side === 'rear' && t.kind === 'patch-panel' ? 'The same jacks from behind, where the cables from the walls come in.' : 'No ports on this side.';
  }
  return (
    <div className={s.words} data-tone={p ? (p.stops ? 'stop' : 'look') : undefined}>
      <span className={s.say}>
        {p && <TriangleAlert size={16} aria-hidden="true" />}
        <span role="status">{p?.aloud}</span>
        {plain && <span>{plain}</span>}
      </span>
      {p?.fix && <Button size="small" onClick={() => onFix(p)}>{p.fix.words}</Button>}
    </div>
  );
}

/** On a phone the drawing scrolls away, and a small one takes its place, so a change can always be seen. */
function Mini({ bench: { shown: t, side, picked }, on }: { bench: Bench; on: boolean }) {
  const held = picked && spans(t, side).find((x) => x.g.id === picked);
  return (
    <div className={s.mini} data-on={on || undefined} aria-hidden="true">
      <svg viewBox={`-1 -1 ${t.width + 2} ${t.height + 2}`}>
        <Gear template={t} side={side} />
        {held && <rect data-held x={held.from - 3} y={2} width={held.to - held.from + 6} height={t.height - 4} rx={3} strokeWidth={t.width / 180} />}
      </svg>
    </div>
  );
}

/** Whether something has scrolled off the top of the screen. */
function useAway(ref: React.RefObject<HTMLElement | null>): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new IntersectionObserver(([e]) => setAway(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-120px 0px 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return away;
}
