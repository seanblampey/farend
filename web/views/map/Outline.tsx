// The map as a list inside a list: the internet, what it comes in to, and whatever hangs off each thing. Screen readers and the keyboard
// use it instead of the drawing, and anyone can ask to see it.
import { memo, useMemo, type KeyboardEvent, type Ref } from 'react';
import { PortLight } from '../../ui/index.ts';
import type { Scene } from './drawing/Drawing.tsx';
import { KindIcon } from './drawing/Things.tsx';
import s from './map.module.css';
import { NO_WAY } from './plan/plan.ts';
import type { Thing } from './plan/wiring.ts';
import { lightOf, sayThing } from './tell.ts';
import { kidsInOrder, outwards, startsInOrder, step, type Way } from './walk.ts';

const WAYS: Record<string, Way> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'home', End: 'end' };
export const wayOf = (key: string): Way | undefined => WAYS[key];
/** Lists stop going deeper here. A chain of a hundred switches carries on in the same list. */
const DEEPEST = 7;

type OutlineProps = {
  scene: Scene;
  /** The one the keyboard would land on. */
  current: string;
  chosen: string | null;
  /** On screen, or only there to be read aloud and walked through. */
  shown: boolean;
  onReach: (id: string | null) => void;
  onChoose: (id: string, byKey: boolean) => void;
  box: Ref<HTMLElement>;
};
/** With a thousand things in it, it is only drawn again when something in it changes, and never because the map moved. */
export const Outline = memo(function Outline({ scene, current, chosen, shown, onReach, onChoose, box }: OutlineProps) {
  const { w, plan } = scene;
  const starts = useMemo(() => startsInOrder(w, plan), [w, plan]);
  const apart = useMemo(() => new Set([...w.islands, ...w.loose]), [w]);
  const [main, rest] = [starts.filter((id) => !apart.has(id)), starts.filter((id) => apart.has(id))];
  const onKeyDown = (e: KeyboardEvent) => {
    const way = wayOf(e.key);
    const from = (e.target as HTMLElement).dataset.thing;
    if (!way || !from || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    e.stopPropagation();
    reach(e.currentTarget as HTMLElement, step(w, plan, from, way));
  };
  return (
    <nav ref={box} className={shown ? s.list : 'only-read-aloud'} aria-label="Everything on the map" onKeyDown={onKeyDown}
      onFocus={(e) => { const id = (e.target as HTMLElement).dataset.thing; if (id && e.target.matches(':focus-visible')) onReach(id); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onReach(null); }}>
      {main.length > 0 && <Branches scene={scene} ids={main} deep={0} current={current} chosen={chosen} onChoose={onChoose} />}
      {rest.length > 0 && <><h2>{NO_WAY}</h2><Branches scene={scene} ids={rest} deep={0} current={current} chosen={chosen} onChoose={onChoose} /></>}
    </nav>
  );
});

const rowOf = (list: HTMLElement | null, id: string) => list?.querySelector<HTMLElement>(`[data-thing="${CSS.escape(id)}"]`);
/** Puts the keyboard on a thing. */
export function reach(list: HTMLElement | null, id: string): void {
  rowOf(list, id)?.focus({ preventScroll: list?.classList.contains('only-read-aloud') });
}
/** Scrolls the list until a thing can be seen, clear of whatever lies over the end of it. */
export const bringUp = (list: HTMLElement | null, id: string): void => rowOf(list, id)?.scrollIntoView({ block: 'nearest' });

type BranchProps = Pick<OutlineProps, 'scene' | 'current' | 'chosen' | 'onChoose'> & { ids: string[]; deep: number };

function Branches({ scene, ids, deep, current, chosen, onChoose }: BranchProps) {
  const { w, plan } = scene;
  const last = deep === DEEPEST;
  return (
    <ul>
      {(last ? outwards(w, plan, ids) : ids).map((id) => {
        const kids = last ? [] : kidsInOrder(w, plan, id);
        return (
          <li key={id}>
            <Leaf scene={scene} t={w.things.get(id) as Thing} current={current === id} chosen={chosen === id} onChoose={onChoose} />
            {kids.length > 0 && <Branches scene={scene} ids={kids} deep={deep + 1} current={current} chosen={chosen} onChoose={onChoose} />}
          </li>
        );
      })}
    </ul>
  );
}

const Leaf = memo(function Leaf({ scene, t, current, chosen, onChoose }: { scene: Scene; t: Thing; current: boolean; chosen: boolean; onChoose: OutlineProps['onChoose'] }) {
  const { site, live, w } = scene;
  // A number stays on the same line as what it counts.
  const more = sayThing(site, live, w, t).replace(/(\d) (?=(Gb|Mb|W|free)\b)|\b(port) (?=\S)/g, '$1$3\u00a0');
  return (
    <button type="button" data-thing={t.id} tabIndex={current ? 0 : -1} aria-current={chosen || undefined} className={s.leaf} onClick={(e) => onChoose(t.id, e.detail === 0)}>
      <PortLight state={lightOf(site, live, w, t).light} /><KindIcon kind={t.kind} size={16} /><span>{t.name}<span className={s.leafMore}>, {more}</span></span>
    </button>
  );
});
