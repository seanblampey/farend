// Where a device lives: a place in a rack, or a room and a spot in words.
import { useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { lookup, templateOf } from '../../../../shared/lookup.ts';
import type { Device, Site, Template } from '../../../../shared/schema.ts';
import { useSiteStore } from '../../../app/site.tsx';
import { DeviceFace } from '../../../draw/Face.tsx';
import { sideToShow } from '../../../draw/flat.ts';
import { Button, Check, Empty, Field, Segments, Select, TextInput } from '../../../ui/index.ts';
import { RackSpot } from './RackSpot.tsx';
import { RackOnTheSpot } from './RackWindow.tsx';
import { RoomField } from './RoomField.tsx';
import { soon } from './focus.ts';
import { resettle, spotNow, type Choice } from './place.ts';
import s from './place.module.css';
import { drawnAt } from './shelf.ts';
import { inOrder, spotsIn } from './spots.ts';

type PlaceFieldProps = {
  site: Site;
  template: Template;
  value: Choice;
  onChange: (c: Choice) => void;
  /** Shown on the front of the equipment while choosing. */
  name: string;
  /** The device being moved. */
  self?: string;
  /** Why it can't go there after all. */
  error?: string | null;
};

export function PlaceField({ site, template: t, value: c, onChange, name, self = '', error }: PlaceFieldProps) {
  const racks = useMemo(() => inOrder(site.racks), [site.racks]);
  const roomy = useMemo(() => new Map(racks.map((r) => [r.id, spotsIn(site, r.id, t, c.side, self).length])), [racks, site, t, c.side, self]);
  const inRack = c.where === 'rack';
  const lost = racks.length > 0 && !roomy.has(c.rackId ?? ''); // somebody else has just removed the one that was chosen, or added the first
  const settle = (p: Partial<Choice>) => onChange(resettle(site, { ...c, ...p }, t, self));
  const elsewhere = racks.find((r) => r.id !== c.rackId && roomy.get(r.id));
  const store = useSiteStore();
  const box = useRef<HTMLElement>(null);
  const why = useId();
  const [adding, setAdding] = useState(false);
  const intoRack = (rackId: string) => {
    onChange(resettle(store.getState().site, { ...c, where: 'rack', rackId }, t, self));
    soon(() => box.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true })); // the button that was pressed has gone
  };
  const addRack = <Button onClick={() => setAdding(true)}>Add a rack</Button>;
  const onwards = elsewhere ? <Button onClick={() => intoRack(elsewhere.id)}>Use {elsewhere.name}</Button> : addRack;
  return (
    <section ref={box} className={s.place} aria-label="Where it goes">
      <div className={s.bar}>
        <Segments label="Where it goes" value={c.where} onChange={(where) => (where === 'rack' ? settle({ where, rackId: c.rackId ?? racks[0]?.id ?? null }) : onChange({ ...c, where }))} options={[{ value: 'rack', label: 'In a rack' }, { value: 'room', label: 'In a room' }]} />
        {inRack && racks.length > 0 && <Segments label="Side of the rack" value={c.side} onChange={(side) => settle({ side })} options={[{ value: 'front', label: 'Front' }, { value: 'rear', label: 'Back' }]} />}
        {inRack && racks.length > 1 && (
          <div className={s.which}>
            <Field label="Rack" hideLabel>
              <Select value={lost ? '' : c.rackId ?? ''} onChange={(e) => settle({ rackId: e.target.value })}>
                {lost && <option value="" disabled>Choose a rack</option>}
                {racks.map((r) => <option key={r.id} value={r.id}>{r.name}{roomy.get(r.id) ? '' : ', no room for it'}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </div>
      {!inRack ? <InRoom site={site} template={t} value={c} onChange={onChange} name={name} self={self} />
        : !racks.length ? <div className={s.bench}><Empty title="No racks yet" actions={addRack}>Once there is a rack, you can put this in it. For now it can go in a room.</Empty></div>
        : lost || !c.rackId ? <div className={s.bench}><Empty title={c.rackId ? 'That rack is no longer there' : 'No rack chosen yet'} actions={onwards}>{c.rackId && 'Someone may have removed it. '}{elsewhere ? 'Use another one, or put this in a room.' : 'No other rack has room for this.'}</Empty></div>
          : (
            <>
              <RackSpot site={site} rackId={c.rackId} template={t} side={c.side} value={c.at} onChange={({ u, offset }) => onChange({ ...c, at: { u, offset } })} name={name} self={self} shelf={c.shelf} wrong={error ? why : undefined} />
              {spotNow(site, c, t, self)?.bare && (
                <div className={s.under}><Check label="Put a shelf in under it" hint="Leave this off if it stands on whatever is below." checked={c.shelf} onChange={(e) => onChange({ ...c, shelf: e.target.checked })} /></div>
              )}
              {!c.at && <div className={s.under}>{onwards}</div>}
            </>
          )}
      {error && <p id={why} className={s.wrong} role="alert">{error}</p>}
      {adding && <RackOnTheSpot onClose={() => setAdding(false)} onAdded={intoRack} />}
    </section>
  );
}

/** A room, a spot in words, and what is in there already, standing on a shelf at one scale. */
function InRoom({ site, template: t, value: c, onChange, name, self = '' }: Omit<PlaceFieldProps, 'error'>) {
  const list = useId();
  const others = useMemo(() => lookup(site).loose.filter((d) => d.id !== self && d.place.type === 'room' && d.place.roomId === (c.room?.id ?? null)), [site, c.room, self]);
  const spots = [...new Set(others.flatMap((d) => (d.place.type === 'room' && d.place.spot ? [d.place.spot] : [])))];
  return (
    <>
      <div className={s.fields}>
        <RoomField site={site} value={c.room} onChange={(room) => onChange({ ...c, room })} />
        <Field label="Where in the room" hint="So the next person can find it, such as Ceiling, above the bar.">
          <TextInput value={c.spot} maxLength={160} list={list} onChange={(e) => onChange({ ...c, spot: e.target.value })} />
        </Field>
        <datalist id={list}>{spots.map((x) => <option key={x} value={x} />)}</datalist>
      </div>
      <div className={s.bench}>
        <div className={s.around}>
          <Thing template={t} name={name || t.model} spot={c.spot} chosen />
          {(c.room || others.length < 13) && others.slice(0, 24).map((d) => <Thing key={d.id} template={templateOf(site, d)} name={d.name} spot={spotOf(d)} />)}
        </div>
        {others.length > 24 && <p className={s.more}>and {others.length - 24} more in {c.room ? c.room.name : 'no particular room'}</p>}
      </div>
    </>
  );
}
const spotOf = (d: Device): string => (d.place.type === 'room' ? d.place.spot : '');

function Thing({ template: t, name, spot, chosen }: { template: Template; name: string; spot: string; chosen?: boolean }) {
  const k = drawnAt(t);
  return (
    <figure className={s.thing} data-chosen={chosen || undefined} style={{ '--w': (t.width + 2) * k, '--h': (t.height + 2) * k } as CSSProperties}>
      <span className={s.face} aria-hidden="true"><DeviceFace template={t} side={sideToShow(t)} label="" /></span>
      <figcaption><b>{name}</b>{spot && <span>{spot}</span>}</figcaption>
    </figure>
  );
}
