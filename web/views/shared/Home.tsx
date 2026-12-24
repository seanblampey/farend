// Where a visitor starts: a search box, and what is in the rack in front of them.
import { Box } from 'lucide-react';
import { useDeferredValue, useMemo, useRef, type KeyboardEvent, type RefObject } from 'react';
import { Link } from 'wouter';
import { deviceLive, type Target } from '../../../shared/live.ts';
import { lookup, unitAt } from '../../../shared/lookup.ts';
import type { Device, SearchHit } from '../../../shared/schema.ts';
import { DEVICE_KINDS, capital, count, isRackBit } from '../../../shared/words.ts';
import { useSite } from '../../app/site.tsx';
import { siteLink } from '../../app/where.ts';
import { useBeside } from '../../app/wide.ts';
import { CableIcon, DeviceIcon, JackIcon, RackIcon, SearchInput } from '../../ui/index.ts';
import { Row } from '../inspect/parts.tsx';
import { SidePanel, type ListPlace, type SheetSize } from '../inspect/SidePanel.tsx';
import { finds, racksInOrder, searchHint } from './door.ts';
import s from './shared.module.css';

const MOST = 24;

const targetOf = (h: SearchHit): Target => (h.type === 'port' ? { type: 'port', deviceId: h.id, portId: h.portId } : h.type === 'host' ? { type: 'host', key: h.id } : h.type === 'site' ? { type: 'site' } : { type: h.type, id: h.id });

type HomeProps = { rackId: string | null; lost: boolean; touch: boolean; q: string; onQ: (q: string) => void; size: SheetSize; onSize: (s: SheetSize) => void; place: RefObject<ListPlace>; field: RefObject<HTMLInputElement | null> };
export function Home({ rackId, lost, touch, q, onQ, size, onSize, place, field }: HomeProps) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const select = useSite((x) => x.select);
  const beside = useBeside();
  const rack = lookup(site).rack.get(rackId ?? '');
  const hint = useMemo(() => searchHint(site), [site]);
  const text = useDeferredValue(q.trim());
  const hits = useMemo(() => (text ? finds(site, live, text, MOST) : []), [site, live, text]);
  const body = useRef<HTMLDivElement>(null);
  // Not only on focus: a phone that puts its keyboard away leaves the field focused, and the sheet may have been pulled down since.
  const rise = () => onSize('full');
  const open = (h: SearchHit | undefined) => {
    if (!h) return;
    field.current?.blur();
    if (h.type === 'rack') onQ('');
    select(targetOf(h));
  };
  const step = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...(body.current?.querySelectorAll<HTMLElement>('li > button') ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    if (e.key === 'ArrowUp' && at <= 0) field.current?.focus(); else rows[at + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };
  return (
    <SidePanel label={rack ? rack.name : site.name} subject={text ? `search ${text}` : `home ${rackId}`} size={size} onSize={onSize} place={place} head={(
      <form role="search" className={s.finder} onSubmit={(e) => { e.preventDefault(); open(hits[0]); }} onKeyDown={step}>
        <SearchInput ref={field} label="Search this site" placeholder={hint} value={q} enterKeyHint="search"
          onFocus={rise} onClick={rise} onChange={(e) => { onQ(e.target.value); rise(); }} onKeyDown={(e) => { if (e.key === 'Escape' && !q) { e.preventDefault(); e.currentTarget.blur(); onSize('peek'); } }} />
        {!beside && size !== 'full' && <p className={s.or}>{rack ? 'or tap a port on the rack' : 'or pick something from the list'}</p>}
      </form>
    )}>
      <div ref={body} className={s.home} onKeyDown={step}>
        {text ? <Results q={text} hits={hits} onOpen={open} /> : <Contents rackId={rackId} lost={lost} touch={touch} />}
      </div>
    </SidePanel>
  );
}

function HitIcon({ hit }: { hit: SearchHit }) {
  const d = useSite((x) => lookup(x.site).device.get(hit.id));
  if (hit.type === 'rack') return <RackIcon size={17} />;
  if (hit.type === 'port') return <JackIcon size={17} />;
  if (hit.type === 'cable') return <CableIcon size={17} />;
  return d ? <DeviceIcon kind={d.kind} size={17} /> : <Box size={17} aria-hidden="true" />;
}

function Results({ q, hits, onOpen }: { q: string; hits: SearchHit[]; onOpen: (h: SearchHit) => void }) {
  if (!hits.length) return <p className={s.none} role="status">Nothing matches “{q}”. Try part of a name, or what is printed on a label.</p>;
  return (
    <>
      <p role="status" className="only-read-aloud">{hits.length === MOST ? 'The best matches' : count(hits.length, 'match', 'matches')}</p>
      <ul className={s.rows}>{hits.map((h) => <Row key={`${h.type} ${h.id} ${h.portId}`} icon={<HitIcon hit={h} />} title={h.title} detail={h.detail} onClick={() => onOpen(h)} />)}</ul>
    </>
  );
}

function Contents({ rackId, lost, touch }: { rackId: string | null; lost: boolean; touch: boolean }) {
  const site = useSite((x) => x.site);
  const l = lookup(site);
  const rack = l.rack.get(rackId ?? '');
  const others = racksInOrder(site).filter((r) => r.id !== rackId);
  const gear = rack ? (l.inRack.get(rack.id) ?? []).filter((d) => !isRackBit(d.kind)) : [];
  const rooms = rack ? [] : byRoom(l.loose, (id) => l.room.get(id)?.name ?? 'Somewhere else');
  return (
    <>
      {rack && lost && <p className={s.lost}>The rack this sign was made for is no longer in the record, so this is {rack.name}.</p>}
      {rack && (
        <div className={s.about}>
          <h2>{rack.name}</h2>
          <p>{[l.room.get(rack.roomId ?? '')?.name, gear.length ? `${touch ? 'Tap' : 'Click'} a port or a cable to see where it goes` : 'There is nothing in it yet'].filter(Boolean).join('. ')}.</p>
        </div>
      )}
      {gear.length > 0 && <section><h3>What’s in it, top to bottom</h3><ul className={s.rows}>{gear.map((d) => <Gear key={d.id} d={d} />)}</ul></section>}
      {rooms.map(([room, things]) => <section key={room}><h3>{room}</h3><ul className={s.rows}>{things.map((d) => <Gear key={d.id} d={d} />)}</ul></section>)}
      {rack && others.length > 0 && (
        <section>
          <h3>Other racks here</h3>
          <ul className={s.rows}>{others.map((r) => <Row key={r.id} to={{ type: 'rack', id: r.id }} icon={<RackIcon size={18} />} title={r.name} detail={l.room.get(r.roomId ?? '')?.name} />)}</ul>
        </section>
      )}
      <footer className={s.foot}>
        <p>You can’t change or break anything from here.</p>
        <p>Do you look after this network? <Link to={siteLink(site.id, 'rack', rack ? { type: 'rack', id: rack.id } : null)}>Sign in to change it</Link></p>
      </footer>
    </>
  );
}

function Gear({ d }: { d: Device }) {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const kind = DEVICE_KINDS[d.kind].one;
  const what = !d.name.toLowerCase().includes(kind.toLowerCase()) && kind;
  // In a rack, what it is and which unit. Out in the building, the place alone finds it.
  const words = [...(d.place.type === 'rack' ? [what, unitAt(site, d)] : [d.place.spot || what]), deviceLive(site, live, d.id).state === 'quiet' && 'gone quiet'].filter(Boolean).join(', ');
  return <Row to={{ type: 'device', id: d.id }} icon={<DeviceIcon kind={d.kind} size={18} />} title={d.name} detail={capital(words)} />;
}

function byRoom(devices: Device[], nameOf: (id: string) => string): [string, Device[]][] {
  const rooms = new Map<string, Device[]>();
  for (const d of devices) {
    const name = nameOf(d.place.type === 'room' ? d.place.roomId ?? '' : '');
    rooms.set(name, [...(rooms.get(name) ?? []), d]);
  }
  return [...rooms];
}
