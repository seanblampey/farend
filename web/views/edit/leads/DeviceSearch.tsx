// Finds what a cable goes to: a device, one of its ports straight away, or a place nobody has recorded.
import { MapPin } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { describeEnd, lookup, portsOf, templateOf, whereIs } from '../../../../shared/lookup.ts';
import type { CableEnd, Device, Site, SiteLive } from '../../../../shared/schema.ts';
import { searchSite } from '../../../../shared/search.ts';
import { Button, DeviceIcon, JackIcon, SearchInput } from '../../../ui/index.ts';
import { openEditor } from '../open.ts';
import { endFor, isFull, likely, portLine, portTitle, roomLine, roomOn, wayTo } from './ends.ts';
import s from './chooser.module.css';
import { makeRoomFor, useArrive } from './useArrive.ts';

type Props = {
  site: Site; live: SiteLive;
  /** What has been typed. It is still there when somebody comes back for another device. */
  text: string;
  onText: (text: string) => void;
  /** The other end of the cable, which decides what fits. */
  other: CableEnd | null;
  /** The cable being moved. */
  mine: string;
  onDevice: (d: Device) => void;
  onPort: (d: Device, portId: string) => void;
  onEnd: (e: CableEnd) => void;
  onWords: (text: string) => void;
};
type Row = { key: string; icon: ReactNode; title: string; detail: string; end: string; full: boolean; pick: () => void };

const MOST = 7;

export function DeviceSearch({ site, live, text, onText, other, mine, onDevice, onPort, onEnd, onWords }: Props) {
  const [at, setAt] = useState(0);
  const q = text.trim();
  const id = useId();
  const box = useArrive<HTMLDivElement>();

  const { rows, more } = useMemo(() => {
    const l = lookup(site);
    const deviceRow = (d: Device): Row => {
      const room = roomOn(site, live, d, other, mine);
      return { key: d.id, icon: <DeviceIcon kind={d.kind} size={18} />, title: d.name, detail: whereIs(site, d), end: roomLine(site, d, room, other), full: isFull(room), pick: () => onDevice(d) };
    };
    // Something on the wall that is already wired back to a panel is reached through that jack.
    const wayRows = (d: Device, portIds: string[]): Row[] => portIds.flatMap((portId) => {
      const end = wayTo(site, d, portId, other, mine);
      return end ? [{ key: `way ${d.id}/${portId}`, icon: <JackIcon size={18} />, title: describeEnd(site, end), detail: `${end.side === 'back' ? 'The back' : 'The front'}, leads to ${d.name}`, end: 'Free', full: false, pick: () => onEnd(end) }] : [];
    });
    if (!q) {
      const all = likely(site, live, other, mine);
      return { rows: all.slice(0, MOST).map(deviceRow), more: all.length - MOST };
    }
    const found = searchSite(site, live, q, 40).flatMap((h): Row[] => {
      const d = l.device.get(h.id);
      if (!d || !portsOf(templateOf(site, d)).size) return [];
      if (h.type === 'device') {
        const row = deviceRow(d);
        const ports = [...portsOf(templateOf(site, d)).keys()];
        return row.full && ports.length <= 4 ? [...wayRows(d, ports), row] : [row];
      }
      if (h.type !== 'port') return [];
      const end = endFor(site, d, h.portId, other, mine);
      return [...(end ? [] : wayRows(d, [h.portId])), { key: `${d.id}/${h.portId}`, icon: <JackIcon size={18} />, title: portTitle(site, h), detail: whereIs(site, d), end: portLine(site, live, d, h.portId, other, mine), full: !end, pick: () => onPort(d, h.portId) }];
    }).slice(0, MOST);
    return { rows: [...found, { key: 'words', icon: <MapPin size={18} aria-hidden="true" />, title: `“${q}”`, detail: 'Use these words, for somewhere that isn’t in the record', end: '', full: false, pick: () => onWords(q) }], more: 0 };
  }, [site, live, q, other, mine, onDevice, onPort, onEnd, onWords]);

  // Typing is asking for the matches, so those are on show.
  useEffect(() => { if (q && box.current) makeRoomFor(box.current); }, [q, box]);

  const nothing = !!q && rows.length === 1;
  const active = Math.min(at, rows.length - 1);
  const onKeyDown = (e: KeyboardEvent) => {
    const move = (n: number) => { e.preventDefault(); const next = (n + rows.length) % rows.length; setAt(next); document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); };
    if (e.key === 'ArrowDown') move(active + 1);
    else if (e.key === 'ArrowUp') move(active - 1);
    // Enter picks from the list here. Left alone it would send the whole form.
    else if (e.key === 'Enter') { e.preventDefault(); rows[active]?.pick(); }
    // Escape clears what was typed first, so it doesn't close the window by surprise.
    else if (e.key === 'Escape' && text) { e.preventDefault(); onText(''); setAt(0); }
  };
  if (!q && !rows.length) {
    return (
      <div ref={box} className={s.nothing}>
        <p><strong>There is nothing to plug into yet.</strong> One end of a cable has to be a port. Add a switch, a panel or anything else that has one, then connect it.</p>
        <Button look="solid" onClick={() => openEditor({ type: 'device-new' })} data-arrive>Add equipment</Button>
      </div>
    );
  }
  return (
    <div ref={box} className={s.search} data-asked={!!q || undefined}>
      <SearchInput label="Find a device or a port" placeholder="A device, or a port like core 19" value={text} onChange={(e) => { onText(e.target.value); setAt(0); }} onKeyDown={onKeyDown} data-arrive
        role="combobox" aria-expanded={rows.length > 0} aria-controls={`${id}-list`} aria-activedescendant={rows[active] ? `${id}-${active}` : undefined} />
      {nothing && <p className={s.none} role="status">Nothing in the record matches “{q}”. You can still use the words as they are.</p>}
      <div id={`${id}-list`} role="listbox" aria-label={q ? 'Matches' : 'Likely places'} className={s.results}>
        {rows.map((r, i) => (
          <div key={r.key} id={`${id}-${i}`} role="option" aria-selected={i === active} className={s.result} data-full={r.full || undefined} onPointerMove={() => setAt(i)} onClick={r.pick}>
            <span className={s.resultIcon}>{r.icon}</span><span className={s.resultWords}><span className={s.resultTitle}>{r.title}</span><span className={s.resultDetail}>{r.detail}</span></span><span className={`${s.resultEnd} num`}>{r.end}</span>
          </div>
        ))}
      </div>
      {more > 0 && <p className={s.more}>Type part of a name, a room or an address to find the other {more}.</p>}
    </div>
  );
}
