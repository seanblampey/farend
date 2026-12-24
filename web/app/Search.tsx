// Find anything: a name, an address, a label, a port. Also goes to every page, and does what can be done from anywhere.
import { Box, MapPin } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import type { Target } from '../../shared/live.ts';
import type { SearchHit } from '../../shared/schema.ts';
import { count } from '../../shared/words.ts';
import { Busy, CableIcon, JackIcon, RackIcon, useModal } from '../ui/index.ts';
import { openEditor } from '../views/edit/open.ts';
import { intoCard } from './arrive.ts';
import { asBackendError } from './backend.ts';
import s from './search.module.css';
import { useSession } from './session.tsx';
import { findWays, waysFrom, type Way } from './ways.ts';
import { siteLink, type Section } from './where.ts';

const ICON: Record<SearchHit['type'], ReactNode> = {
  site: <MapPin size={17} aria-hidden="true" />, rack: <RackIcon size={17} />, device: <Box size={17} aria-hidden="true" />, port: <JackIcon size={17} />, cable: <CableIcon size={17} />, host: <Box size={17} aria-hidden="true" />,
};

/** `isSure` is for what stays at the top whatever else is found. */
type Row = { key: string; icon: ReactNode; title: string; detail: string; isSure?: boolean; open: () => void };
/** What was found for the text in `to`. */
type Answer = { to: string; hits: SearchHit[]; problem?: string };

const targetOf = (h: SearchHit): Target | null => (h.type === 'port' ? { type: 'port', deviceId: h.id, portId: h.portId } : h.type === 'host' ? { type: 'host', key: h.id } : h.type === 'site' ? null : { type: h.type, id: h.id });

type SearchProps = {
  siteId?: string;
  /** Where they are. What is found on the map stays on the map. */
  section?: Section;
  /** Shows the keyboard shortcuts. */
  onKeys?: () => void;
  onClose: () => void;
};
export function SearchDialog({ siteId, section, onKeys, onClose }: SearchProps) {
  const { backend, can } = useSession();
  const [, go] = useLocation();
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState<Answer>({ to: '', hits: [] });
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  /** Enter was pressed before there was an answer. */
  const isHurried = useRef(false);
  const id = useId();
  const text = q.trim();
  const isWaiting = !!text && answer.to !== text;
  useModal(box);
  useEffect(() => {
    if (!text) return;
    let current = true;
    const put = (x: Omit<Answer, 'to'>): void => { if (current) { setAnswer({ to: text, ...x }); setAt(0); } };
    const wait = setTimeout(() => backend.search(text).then((hits) => put({ hits }), (e: unknown) => put({ hits: [], problem: asBackendError(e).message })), 90);
    return () => { current = false; clearTimeout(wait); };
  }, [backend, text]);

  const ways = useMemo(() => waysFrom(siteId, can), [siteId, can]);
  const rows = useMemo<Row[]>(() => {
    const { sure, maybe } = findWays(ways, text);
    const follow = (w: Way) => () => { if (w.to) go(w.to); else if (w.edit) openEditor(w.edit); else onKeys?.(); };
    const row = (w: Way, isSure: boolean): Row => ({ key: w.id, icon: <w.Icon size={17} aria-hidden="true" />, title: w.title, detail: w.detail, isSure, open: follow(w) });
    // Things on this site first, then the same search across every other site.
    const found = (text ? [...answer.hits] : []).sort((a, b) => Number(b.siteId === siteId) - Number(a.siteId === siteId)).map((h): Row => ({
      key: `${h.siteId}/${h.type}/${h.id}/${h.portId}`, icon: ICON[h.type], title: h.title, detail: h.siteId === siteId || h.type === 'site' ? h.detail : [h.siteName, h.detail].filter(Boolean).join(', '),
      open: () => { go(siteLink(h.siteId, h.type === 'host' ? 'network' : section === 'map' && h.type !== 'rack' ? 'map' : 'rack', targetOf(h))); if (h.type !== 'site') intoCard(); },
    }));
    return [...sure.map((w) => row(w, true)), ...found, ...maybe.map((w) => row(w, false))];
  }, [ways, answer, text, siteId, section, go, onKeys]);

  const open = (r: Row | undefined): void => { if (r) { onClose(); r.open(); } };
  useEffect(() => { if (isHurried.current && !isWaiting) { isHurried.current = false; open(rows[0]); } });
  const onKeyDown = (e: KeyboardEvent) => {
    const move = (n: number) => { e.preventDefault(); if (rows.length) { const next = (n + rows.length) % rows.length; setAt(next); document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); } };
    if (e.key === 'ArrowDown') move(at + 1);
    else if (e.key === 'ArrowUp') move(at - 1);
    else if (e.key === 'Enter') {
      e.preventDefault();
      // Until the answer is there, the list still shows what was found for the letters before.
      if (isWaiting && at === 0 && !rows[0]?.isSure) isHurried.current = true; else open(rows[at]);
    }
  };
  const type = (to: string): void => { setQ(to); setAt(0); isHurried.current = false; };
  const isEmpty = !!text && !isWaiting && (!rows.length || !!answer.problem);
  return (
    <dialog ref={box} className={s.box} aria-label="Find anything" onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === box.current) onClose(); }}>
      <div className={s.top}>
        <input autoFocus className={s.input} value={q} onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown} placeholder="Name, address, label or port" aria-label="Find anything"
          role="combobox" aria-expanded={rows.length > 0} aria-controls={`${id}-list`} aria-activedescendant={rows[at] ? `${id}-${at}` : undefined} autoComplete="off" spellCheck={false} />
        {isWaiting && <Busy />}
      </div>
      <div id={`${id}-list`} role="listbox" aria-label="Results" className={s.list}>
        {rows.map((r, i) => (
          <div key={r.key} id={`${id}-${i}`} role="option" aria-selected={i === at} className={s.row} onPointerMove={() => setAt(i)} onClick={() => open(r)}>
            {r.icon}<span className={s.title}>{r.title}</span><span className={s.detail}>{r.detail}</span>
          </div>
        ))}
      </div>
      <p className={isEmpty ? s.none : 'only-read-aloud'} role="status">
        {!text || isWaiting ? '' : answer.problem ?? (rows.length ? count(rows.length, 'match', 'matches') : `Nothing matches “${text}”. Try part of a name, the last digits of an address, or what is printed on a label.`)}
      </p>
    </dialog>
  );
}
