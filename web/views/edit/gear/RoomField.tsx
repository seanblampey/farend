// Pick a room, or name a new one without leaving the window.
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { makeRoom } from '../../../../shared/make.ts';
import type { Room, Site } from '../../../../shared/schema.ts';
import { Button, Field, Select, TextInput } from '../../../ui/index.ts';
import { readName, roomNamed } from './checks.ts';
import s from './place.module.css';

const NEW = '+';

type RoomFieldProps = {
  site: Site;
  /** May be a room that is not in the site yet: it is added when the window is saved. */
  value: Room | null;
  onChange: (room: Room | null) => void;
  label?: string;
  none?: string;
};

export function RoomField({ site, value, onChange, label = 'Room', none = 'Not sure yet' }: RoomFieldProps) {
  const [naming, setNaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const ask = () => { setNaming(''); requestAnimationFrame(() => box.current?.focus()); };
  const stop = () => { setNaming(null); setError(null); requestAnimationFrame(() => document.getElementById(id)?.querySelector('select')?.focus()); };
  const use = () => {
    const name = readName(naming ?? '', 'the room');
    if (name.error) { setError(name.error); return; }
    onChange(roomNamed(site, name.value) ?? makeRoom(name.value));
    stop();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Enter belongs to this little question and not to the whole window, and so does Escape.
    if (e.key === 'Enter') { e.preventDefault(); use(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
  };
  if (naming !== null) return (
    <div className={s.newRoom}>
      <Field label="New room" error={error}><TextInput ref={box} value={naming} maxLength={120} onChange={(e) => { setNaming(e.target.value); setError(null); }} onKeyDown={onKeyDown} /></Field>
      <Button look="solid" onClick={use}>Use it</Button>
      <Button look="plain" onClick={stop}>Cancel</Button>
    </div>
  );
  const isNew = value && !site.rooms.some((r) => r.id === value.id);
  return (
    <div id={id} className={s.roomField}>
      <Field label={label} hint={isNew ? `${value.name} will be added as a new room.` : undefined}>
        <Select value={value?.id ?? ''} onChange={(e) => { if (e.target.value === NEW) ask(); else onChange(site.rooms.find((r) => r.id === e.target.value) ?? (value?.id === e.target.value ? value : null)); }}>
          <option value="">{none}</option>
          {site.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          {isNew && <option value={value.id}>{value.name}</option>}
          <option value={NEW}>Add a room…</option>
        </Select>
      </Field>
    </div>
  );
}
