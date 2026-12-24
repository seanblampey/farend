// Pick a room, or name a new one without leaving the window.
import { X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { makeRoom } from '../../../../shared/make.ts';
import type { Room, Site } from '../../../../shared/schema.ts';
import { Field, IconButton, Select, TextInput } from '../../../ui/index.ts';
import { roomFor, roomNamed } from './checks.ts';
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
  const [asked, setAsked] = useState<{ text: string; fresh: Room; before: Room | null } | null>(null);
  const known = (r: Room): boolean => site.rooms.some((x) => x.id === r.id);
  // Once the window is saved the new room is one like any other, for the next device that goes in it.
  const naming = asked && !known(asked.fresh) ? asked : null;
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  const ask = () => { setAsked({ text: '', fresh: makeRoom(''), before: value }); requestAnimationFrame(() => box.current?.focus()); };
  const stop = () => { setAsked(null); requestAnimationFrame(() => document.getElementById(id)?.querySelector('select')?.focus()); };
  if (naming) {
    // It counts from the first letter, so nobody can save the window and lose what they typed.
    const type = (text: string) => { setAsked({ ...naming, text }); onChange(roomFor(site, text, naming)); };
    const cancel = () => { onChange(naming.before); stop(); };
    const onKeyDown = (e: KeyboardEvent) => {
      // Enter belongs to this little question and not to the whole window, and so does Escape.
      if (e.key === 'Enter') { e.preventDefault(); stop(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
    };
    const same = roomNamed(site, naming.text);
    return (
      <div className={s.newRoom}>
        <Field label="New room" hint={same ? `${same.name} is in the record already, so it goes in there.` : 'Added when you save.'}>
          <TextInput ref={box} value={naming.text} maxLength={120} onChange={(e) => type(e.target.value)} onKeyDown={onKeyDown} />
        </Field>
        <IconButton icon={<X size={17} />} label="Back to the list of rooms" onClick={cancel} />
      </div>
    );
  }
  const isNew = value && !known(value);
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
