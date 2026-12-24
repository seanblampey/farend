// Find anything: a name, an address, a label, a port. Also jumps to pages.
import { Box, MapPin } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import type { Target } from '../../shared/live.ts';
import type { SearchHit } from '../../shared/schema.ts';
import { Busy, CableIcon, JackIcon, RackIcon, useModal } from '../ui/index.ts';
import { intoCard } from './arrive.ts';
import s from './search.module.css';
import { useSession } from './session.tsx';
import { siteLink, type Section } from './where.ts';

const ICON: Record<SearchHit['type'], ReactNode> = {
  site: <MapPin size={17} aria-hidden="true" />, rack: <RackIcon size={17} />, device: <Box size={17} aria-hidden="true" />, port: <JackIcon size={17} />, cable: <CableIcon size={17} />, host: <Box size={17} aria-hidden="true" />,
};

type Row = { key: string; icon: ReactNode; title: string; detail: string; to: string; /** Something with a card of its own, and not a page or a whole site. */ hasCard?: boolean };

const targetOf = (h: SearchHit): Target | null => (h.type === 'port' ? { type: 'port', deviceId: h.id, portId: h.portId } : h.type === 'host' ? { type: 'host', key: h.id } : h.type === 'site' ? null : { type: h.type, id: h.id });

const PAGES: { words: string; title: string; section: Section }[] = [
  { words: 'racks 3d front', title: 'Racks', section: 'rack' },
  { words: 'map path internet topology', title: 'Map', section: 'map' },
  { words: 'devices list equipment', title: 'Devices', section: 'devices' },
  { words: 'cables leads list', title: 'Cables', section: 'cables' },
  { words: 'network scan suggestions found', title: 'Network', section: 'network' },
  { words: 'history activity changes', title: 'History', section: 'history' },
  { words: 'share print qr labels', title: 'Share and print', section: 'share' },
];

export function SearchDialog({ siteId, section, onClose }: { siteId?: string; /** Where they are. What is found on the map stays on the map. */ section?: Section; onClose: () => void }) {
  const { backend } = useSession();
  const [, go] = useLocation();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ for: string; list: SearchHit[] }>({ for: '', list: [] });
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  const text = q.trim();
  useModal(box);
  useEffect(() => {
    if (!text) return;
    let current = true;
    const wait = setTimeout(() => backend.search(text).then((list) => { if (current) { setHits({ for: text, list }); setAt(0); } }, () => { if (current) setHits({ for: text, list: [] }); }), 90);
    return () => { current = false; clearTimeout(wait); };
  }, [backend, text]);

  const rows = useMemo<Row[]>(() => {
    const pages: Row[] = siteId
      ? PAGES.filter((p) => !text || `${p.title} ${p.words}`.toLowerCase().split(' ').some((w) => w.startsWith(text.toLowerCase()))).map((p) => ({ key: p.section, icon: <MapPin size={17} aria-hidden="true" />, title: p.title, detail: 'Page', to: siteLink(siteId, p.section) }))
      : [];
    if (!text) return pages;
    // Things on this site first, then the same search across every other site.
    const found = [...hits.list].sort((a, b) => Number(b.siteId === siteId) - Number(a.siteId === siteId)).map((h) => ({
      key: `${h.siteId}/${h.type}/${h.id}/${h.portId}`, icon: ICON[h.type], title: h.title, detail: h.siteId === siteId || h.type === 'site' ? h.detail : [h.siteName, h.detail].filter(Boolean).join(', '),
      to: siteLink(h.siteId, h.type === 'host' ? 'network' : section === 'map' && h.type !== 'rack' ? 'map' : 'rack', targetOf(h)), hasCard: h.type !== 'site',
    }));
    return [...found, ...pages];
  }, [hits, text, siteId, section]);

  const open = (r: Row | undefined) => { if (r) { onClose(); go(r.to); if (r.hasCard) intoCard(); } };
  const onKeyDown = (e: KeyboardEvent) => {
    const move = (n: number) => { e.preventDefault(); if (rows.length) { const next = (n + rows.length) % rows.length; setAt(next); document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); } };
    if (e.key === 'ArrowDown') move(at + 1);
    else if (e.key === 'ArrowUp') move(at - 1);
    else if (e.key === 'Enter') { e.preventDefault(); open(rows[at]); }
  };
  const busy = !!text && hits.for !== text;
  return (
    <dialog ref={box} className={s.box} aria-label="Find anything" onCancel={(e) => { e.preventDefault(); onClose(); }} onPointerDown={(e) => { if (e.target === box.current) onClose(); }}>
      <div className={s.top}>
        <input autoFocus className={s.input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} placeholder="A name, an address, a label or a port" aria-label="Find anything"
          role="combobox" aria-expanded={rows.length > 0} aria-controls={`${id}-list`} aria-activedescendant={rows[at] ? `${id}-${at}` : undefined} autoComplete="off" spellCheck={false} />
        {busy && <Busy />}
      </div>
      <div id={`${id}-list`} role="listbox" aria-label="Results" className={s.list}>
        {rows.map((r, i) => (
          <div key={r.key} id={`${id}-${i}`} role="option" aria-selected={i === at} className={s.row} onPointerMove={() => setAt(i)} onClick={() => open(r)}>
            {r.icon}<span className={s.title}>{r.title}</span><span className={s.detail}>{r.detail}</span>
          </div>
        ))}
      </div>
      {!!text && !busy && !hits.list.length && <p className={s.none} role="status">Nothing matches “{text}”. Try part of a name, the last digits of an address, or what is printed on a label.</p>}
    </dialog>
  );
}
