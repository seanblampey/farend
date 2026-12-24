// The ports on a device as a list: the way in for the keyboard, screen readers and small screens.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { count } from '../../../../shared/words.ts';
import { plugOf } from '../../../draw/lead.ts';
import { Socket } from '../../../draw/Socket.tsx';
import { Tape } from '../../../ui/index.ts';
import { easyOnes, isOpen, type Jack, type Room } from './ends.ts';
import s from './chooser.module.css';

type Props = {
  jacks: Jack[];
  /** The ones that can be chosen, by how they stand. */
  room: Room;
  about: (j: Jack) => { full: string; brief: string };
  /** Where the keyboard starts. */
  start: string;
  onChoose: (id: string) => void;
  /** Which one the mouse or the arrow keys are on, so it can be pointed out in the picture. '' for none. */
  onNear: (id: string) => void;
};

/** One tab stop for the whole list. Arrow keys move around it, and typing a number goes straight to that port. */
export function JackList({ jacks, room, about, start, onChoose, onNear }: Props) {
  const free = jacks.filter((j) => room.own.includes(j) || easyOnes(room).includes(j));
  // USB, the console and power go under a title of their own when there are ports as well, so the first list is the one the words above it counted.
  const extra = room.free.length || room.slots.length ? free.filter((j) => room.rest.includes(j) || room.power.includes(j)) : [];
  const main = free.filter((j) => !extra.includes(j));
  const taken = jacks.filter((j) => !isOpen(j));
  const [at, setAt] = useState(start || (jacks[0]?.id ?? ''));
  const box = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', when: 0 });

  const go = (el: HTMLElement | null | undefined) => { el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'nearest' }); onNear(el?.dataset.jack ?? ''); };
  const point = (e: PointerEvent) => { if (e.pointerType === 'mouse') onNear((e.target as Element).closest<HTMLElement>('[data-jack]')?.dataset.jack ?? ''); };

  const onKeyDown = (e: KeyboardEvent) => {
    const all = [...(box.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (i < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    const step: Record<string, HTMLElement | undefined> = { ArrowRight: all[i + 1], ArrowLeft: all[i - 1], Home: all[0], End: all.at(-1), ArrowDown: beside(all, all[i], 1), ArrowUp: beside(all, all[i], -1) };
    if (e.key in step) { e.preventDefault(); go(step[e.key]); return; }
    if (e.key.length !== 1 || e.key === ' ') return;
    typed.current = { text: (e.timeStamp - typed.current.when < 900 ? typed.current.text : '') + e.key.toLowerCase(), when: e.timeStamp };
    const { text } = typed.current;
    const by = (fits: (name: string) => boolean) => jacks.find((j) => fits(j.printed.toLowerCase()) || fits(j.name.toLowerCase()));
    const hit = by((name) => name === text) ?? by((name) => name.startsWith(text));
    if (hit) { e.preventDefault(); go(all.find((b) => b.dataset.jack === hit.id)); }
  };

  const isLong = (j: Jack): boolean => about(j).brief.length > 5;
  const row = (j: Jack) => {
    const open = isOpen(j);
    const { brief } = about(j);
    return (
      <li key={j.id} data-wide={isLong(j) || undefined}>
        <button type="button" className={s.jack} data-jack={j.id} data-taken={!open || undefined} tabIndex={at === j.id ? 0 : -1} data-arrive={at === j.id || undefined} aria-disabled={!open || undefined} onFocus={() => setAt(j.id)} onClick={() => onChoose(j.id)}>
          <Socket kind={j.kind} plug={plugOf(j.cable)} /><Tape>{j.name}</Tape><span className={s.jackWords}>{brief}</span>
        </button>
      </li>
    );
  };
  // Numbers go many to a row. Names such as SFP+ 1 get rows of their own, wide enough to read.
  const freeRows = (list: Jack[]) => {
    const short = list.filter((j) => !isLong(j));
    return list.length > 0 && <ul className={s.free} data-words={short.some((j) => about(j).brief) || undefined} style={{ '--letters': Math.max(2, ...short.map((j) => j.name.length)) } as CSSProperties}>{list.map(row)}</ul>;
  };
  const isNumber = (j: Jack): boolean => j.printed.length <= 3;
  const freePart = (title: string, list: Jack[]) => list.length > 0 && <section><h4>{title}</h4>{freeRows(list.filter(isNumber))}{freeRows(list.filter((j) => !isNumber(j)))}</section>;
  const part = (title: string, list: Jack[]) => list.length > 0 && <section><h4>{title}</h4><ul className={s.taken}>{list.map(row)}</ul></section>;
  return (
    <div ref={box} className={s.lists} onKeyDown={onKeyDown} onPointerOver={point} onPointerLeave={() => onNear('')} onBlur={() => onNear('')}>
      {freePart('Free', main)}
      {freePart('Other free sockets', extra)}
      {part('Turned off', room.off)}
      {part('Shares a port that is in use', room.shared)}
      {part('In use, but not in the record', room.seen)}
      {part(taken.length < jacks.length ? 'Already used' : `All ${count(taken.length, 'port')} are used`, taken)}
    </div>
  );
}

/** The nearest button in the next row down, or up, going by where they are on screen. */
function beside(all: HTMLElement[], from: HTMLElement, way: 1 | -1): HTMLElement | undefined {
  const at = from.getBoundingClientRect();
  const ahead = all.map((el) => ({ el, box: el.getBoundingClientRect() })).filter(({ box }) => (way > 0 ? box.top > at.bottom - 4 : box.bottom < at.top + 4));
  const row = way > 0 ? Math.min(...ahead.map((x) => x.box.top)) : Math.max(...ahead.map((x) => x.box.top));
  return ahead.filter((x) => Math.abs(x.box.top - row) < 4).sort((x, y) => Math.abs(x.box.left - at.left) - Math.abs(y.box.left - at.left))[0]?.el;
}
