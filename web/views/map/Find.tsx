// Find a thing by name. Everything that matches lights up on the map as you type.
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { IconButton, SearchInput } from '../../ui/index.ts';
import { KindIcon } from './drawing/Things.tsx';
import { matching } from './find.ts';
import s from './map.module.css';
import type { Thing, Wiring } from './plan/wiring.ts';

const MOST = 8;
type FindProps = {
  w: Wiring;
  /** What matches so far, or null while nothing has been typed. */
  onFound: (ids: string[] | null) => void;
  /** Moving down the list with the arrow keys. */
  onAim: (id: string | null) => void;
  onPick: (id: string) => void;
  onClose: () => void;
};
export function Find({ w, onFound, onAim, onPick, onClose }: FindProps) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const id = useId();
  const found = useMemo(() => matching(w, text), [w, text]);
  const shown = found.slice(0, MOST);
  const rooms = useMemo(() => new Map(w.rooms.map((r) => [r.id, r.name])), [w]);
  useEffect(() => { onFound(text.trim() ? found.map((t) => t.id) : null); }, [found, text, onFound]);
  useEffect(() => () => { onFound(null); onAim(null); }, [onFound, onAim]);

  const onKeyDown = (e: KeyboardEvent) => {
    const move = (n: number) => { e.preventDefault(); if (!shown.length) return; const next = (n + shown.length) % shown.length; setAt(next); onAim(shown[next].id); };
    if (e.key === 'ArrowDown') move(at + 1);
    else if (e.key === 'ArrowUp') move(at - 1);
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[at]) onPick(shown[at].id); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  return (
    <div className={s.find} role="search">
      <div className={s.findTop}>
        <SearchInput label="Find on the map" placeholder="A name, a room, or ‘camera’" value={text} cross={false} autoFocus onChange={(e) => { setText(e.target.value); setAt(0); onAim(null); }} onKeyDown={onKeyDown}
          role="combobox" aria-expanded={shown.length > 0} aria-controls={`${id}-list`} aria-activedescendant={shown[at] ? `${id}-${at}` : undefined} />
        <IconButton icon={<X size={18} />} label="Close" onClick={onClose} />
      </div>
      {shown.length > 0 && (
        <ul id={`${id}-list`} role="listbox" aria-label="On the map">
          {shown.map((t, i) => <Match key={t.id} id={`${id}-${i}`} t={t} room={t.kind === 'internet' ? 'Internet' : rooms.get(t.room) ?? ''} on={i === at} onOver={() => setAt(i)} onPick={() => onPick(t.id)} />)}
        </ul>
      )}
      {text.trim() && <p className={s.findWords} role="status">{!found.length ? `Nothing on the map matches “${text.trim()}”.` : found.length > MOST ? `${found.length} match. They stand out on the map.` : ''}</p>}
    </div>
  );
}

const Match = ({ id, t, room, on, onOver, onPick }: { id: string; t: Thing; room: string; on: boolean; onOver: () => void; onPick: () => void }) => (
  <li id={id} role="option" aria-selected={on} className={s.match} onPointerMove={onOver} onClick={onPick}><KindIcon kind={t.kind} size={16} /><span className={`clip ${s.matchName}`}>{t.name}</span><span className="clip">{room}</span></li>
);
