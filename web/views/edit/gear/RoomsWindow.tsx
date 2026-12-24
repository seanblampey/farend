// The rooms of a site: add, rename where they stand, remove. Each change is saved as it is made.
import { Trash2 } from 'lucide-react';
import { useCallback, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { makeRoom } from '../../../../shared/make.ts';
import type { Room, Site } from '../../../../shared/schema.ts';
import { count } from '../../../../shared/words.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, Empty, Field, IconButton, TextInput, startHere } from '../../../ui/index.ts';
import { inRoom, readName, roomNamed } from './checks.ts';
import { backTo, soon } from './focus.ts';
import s from './rooms.module.css';

/** 'One rack and 16 devices', or nothing at all. */
const holds = (site: Site, id: string): string => {
  const { racks, devices } = inRoom(site, id);
  return [racks && count(racks, 'rack'), devices && count(devices, 'device')].filter(Boolean).join(', ') || 'Nothing in it';
};

/** Why a room can't have this name, or null. */
function trouble(site: Site, text: string, self = ''): string | null {
  const name = readName(text, 'the room');
  return name.error ?? (roomNamed(site, name.value, self) ? 'There is already a room called that.' : null);
}

export function RoomsWindow({ onClose }: { onClose: () => void }) {
  const { change } = useSiteStore().getState();
  const site = useSite((x) => x.site);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLInputElement | null>(null);
  const start = useCallback((el: HTMLInputElement | null) => { box.current = el; startHere(el); }, []);
  const list = useRef<HTMLUListElement>(null);

  const add = async () => {
    const wrong = trouble(site, name);
    if (wrong) { setError(wrong); box.current?.focus(); return; }
    const room = makeRoom(name.trim());
    setName('');
    setError(null);
    box.current?.focus();
    if (await change([{ op: 'room.add', room }], `${room.name} added`)) soon(() => list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }));
  };
  const remove = (room: Room) => {
    const { racks, devices } = inRoom(site, room.id);
    const left = [racks && count(racks, 'rack'), devices && count(devices, 'device')].filter(Boolean).join(' and ');
    void change([{ op: 'room.remove', id: room.id }], left ? `${room.name} removed. ${left} ${racks + devices === 1 ? 'is' : 'are'} now without a room.` : `${room.name} removed`);
    backTo(box.current);
  };
  /** A name that is being changed is saved when its box is left, and going back doesn't leave the box by itself. */
  const leave = () => { (document.activeElement as HTMLElement | null)?.blur(); onClose(); };
  return (
    <Dialog title="Rooms" width={560} keepOpen unsaved={!!name.trim()} onClose={leave} onSubmit={() => void add()}
      foot={(
        <div className={s.add}>
          <Field label="New room" error={error}><TextInput ref={start} value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setError(null); }} /></Field>
          <Button type="submit" look="main">Add the room</Button>
        </div>
      )}>
      {site.rooms.length
        ? <ul ref={list} className={s.rooms}>{site.rooms.map((r) => <RoomLine key={r.id} site={site} room={r} onRename={(to) => change([{ op: 'room.update', id: r.id, patch: { name: to } }], `${r.name} is now called ${to}`)} onRemove={() => remove(r)} />)}</ul>
        : <div className={s.none}><Empty title="No rooms yet">Rooms say where things are, for gear that isn’t in a rack: Office, Taproom, Hall cupboard. Add the first one below.</Empty></div>}
    </Dialog>
  );
}

function RoomLine({ site, room, onRename, onRemove }: { site: Site; room: Room; onRename: (to: string) => Promise<boolean>; onRemove: () => void }) {
  // null while nobody is typing, so a name changed somewhere else shows here too.
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    if (typed === null || typed.trim() === room.name) { setTyped(null); setError(null); return; }
    const wrong = trouble(site, typed, room.id);
    setError(wrong);
    if (!wrong) void onRename(typed.trim()).then(() => setTyped(null));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
    if (e.key === 'Escape' && typed !== null) { e.preventDefault(); e.stopPropagation(); setTyped(null); setError(null); }
  };
  const inside = holds(site, room.id);
  return (
    <li className={s.room} style={{ '--letters': inside.length } as CSSProperties}>
      <div className={s.name}><Field label={`Name of ${room.name}`} hideLabel error={error}><TextInput value={typed ?? room.name} maxLength={120} onChange={(e) => { setTyped(e.target.value); setError(null); }} onBlur={save} onKeyDown={onKeyDown} /></Field></div>
      <span className={s.holds}>{inside}</span>
      <IconButton icon={<Trash2 size={17} />} label={`Remove ${room.name}`} onClick={onRemove} />
    </li>
  );
}
