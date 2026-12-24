// Adds a rack or changes one. The drawing on the left is the rack as it will be.
import { useId, useMemo, useRef, useState, type CSSProperties, type SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { lookup } from '../../../../shared/lookup.ts';
import { RACK_UNIT, makeRack } from '../../../../shared/make.ts';
import type { Rack, RackKind, Site } from '../../../../shared/schema.ts';
import { RACK_KINDS, count } from '../../../../shared/words.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, Field, Segments, TextArea, TextInput, startHere, useChanged } from '../../../ui/index.ts';
import { Gone } from '../leads/Gone.tsx';
import { RackKindPicture } from './RackKindPicture.tsx';
import { RackRow } from './RackRow.tsx';
import { RoomField } from './RoomField.tsx';
import { RackNames, SlimRack } from './SlimRack.tsx';
import { Stepper } from './Stepper.tsx';
import { focusSlip } from './focus.ts';
import g from './gear.module.css';
import { USUAL_SIZE, lastOrder, placeInRow, rackOps, sizeTrouble, sticksOut, suggestRack, type RackForm } from './rack.ts';
import s from './rack.module.css';

const KINDS = Object.keys(RACK_KINDS) as RackKind[];

type RackWindowProps = { /** Leave out to add one. */ id?: string; /** Starts at how tall it is instead of at its name. */ size?: boolean; onClose: () => void; /** Gets the new rack instead of showing it, for a window that needs one. */ onAdded?: (rackId: string) => void };

export function RackWindow({ id, size, onClose, onAdded }: RackWindowProps) {
  const site = useSite((x) => x.site);
  // What it was when the window opened, so only this person's own changes are sent.
  const [before] = useState(() => (id ? lookup(site).rack.get(id) ?? null : null));
  if (id && !lookup(site).rack.has(id)) return <Gone title="Edit a rack" what="rack" onClose={onClose} />;
  return <RackEditor key={id ?? 'new'} site={site} before={before} size={size} onClose={onClose} onAdded={onAdded} />;
}

/** Adds a rack over the top of another window, which stays as it was. */
export function RackOnTheSpot(p: Required<Pick<RackWindowProps, 'onClose' | 'onAdded'>>) {
  // It sits outside that window, but React passes its events on all the same. Saving the rack must not save that window too, and Escape must not close both.
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  const keepIn = { onSubmit: stop, onCancel: stop };
  return createPortal(<div {...keepIn}><RackWindow {...p} /></div>, document.body);
}

function start(site: Site, before: Rack | null): RackForm {
  const rack = before ?? makeRack({ name: '', kind: 'floor', ...USUAL_SIZE.floor, order: lastOrder(site.racks) });
  return { rack, room: lookup(site).room.get(rack.roomId ?? '') ?? null, at: before ? placeInRow(site.racks, before) : site.racks.length };
}

function RackEditor({ site, before, size, onClose, onAdded }: { site: Site; before: Rack | null } & Omit<RackWindowProps, 'id'>) {
  const store = useSiteStore();
  const [form, setForm] = useState(() => start(site, before));
  const changed = useChanged(form);
  const [typed, setTyped] = useState({ name: !!before, size: !!before });
  const [nameless, setNameless] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  // A new rack shows at once, before the server has answered, so it is left out of its own row.
  const racks = useMemo(() => site.racks.filter((r) => r.id !== form.rack.id || before), [site.racks, form.rack.id, before]);
  const around = useMemo(() => ({ ...site, racks }), [site, racks]);
  const name = typed.name ? form.rack.name : suggestRack(around, form.rack.kind, form.room);
  const rack = useMemo(() => ({ ...form.rack, name }), [form.rack, name]);
  const put = (p: Partial<Rack>) => setForm((f) => ({ ...f, rack: { ...f.rack, ...p } }));
  // Drawn again when its shape changes, not for every letter of a name or a note.
  const { kind, units, inches } = rack;
  const drawing = useMemo(() => {
    const shape = { ...form.rack, kind, units, inches };
    return <div className={s.standing}><SlimRack site={site} rack={shape} label={`${RACK_KINDS[kind].name}, ${count(units, 'unit')} tall`} /><RackNames site={site} rack={shape} /></div>;
  }, [site, form.rack.id, kind, units, inches]);
  const wrong = before ? sizeTrouble(site, before, rack) : {};
  const why = useId();
  const deep = before ? sticksOut(site, before.id, rack.depth) : '';

  const save = async () => {
    if (busy) return;
    const ready = rackOps(around, { ...form, rack }, before);
    if (ready.slips) { setNameless(ready.slips.name ?? null); focusSlip(() => frame.current); return; }
    if (!ready.ops.length) { onClose(); return; }
    setBusy(true);
    // Over another window the message's Undo would be out of reach, and the new rack is there to see.
    const ok = await store.getState().change(ready.ops, onAdded ? undefined : `${rack.name.trim()} ${before ? 'changed' : 'added'}`);
    setBusy(false);
    if (!ok) return;
    onClose();
    if (onAdded) { onAdded(rack.id); return; }
    if (before) return;
    const now = store.getState();
    if (now.rackId) now.showRack(rack.id);
    now.select({ type: 'rack', id: rack.id });
  };
  return (
    <Dialog title={before ? `Edit ${before.name}` : 'Add a rack'} width={1120} keepOpen unsaved={changed} onClose={onClose} onSubmit={() => void save()}
      foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>{before ? 'Save changes' : 'Add the rack'}</Button></>}>
      <div ref={frame} className={`${g.fill} ${s.window}`}>
        <div className={s.show}>
          <div className={s.stage} data-kind={rack.kind} style={{ '--units': rack.units } as CSSProperties}>
            {drawing}
          </div>
          <p className={s.size}><b>{count(rack.units, 'unit')} tall</b><span>That is {Math.round((rack.units * RACK_UNIT) / 10)} cm of space for gear.</span></p>
        </div>
        <div className={g.right}>
          <div className={g.details}>
            <div className={s.kinds} role="radiogroup" aria-label="Kind of rack">
              {KINDS.map((k) => (
                <label key={k} className={s.kind}>
                  <input type="radio" name="rack-kind" checked={rack.kind === k} onChange={() => put({ kind: k, ...(typed.size ? {} : USUAL_SIZE[k]) })} aria-describedby={`about-${k}`} />
                  <RackKindPicture kind={k} /><b>{RACK_KINDS[k].name}</b><span id={`about-${k}`}>{RACK_KINDS[k].about}</span>
                </label>
              ))}
            </div>
            <div className={g.pair}>
              <Field label="Name" error={nameless}><TextInput ref={size ? undefined : startHere} value={name} maxLength={120} spellCheck={false} onFocus={(e) => { if (!typed.name) e.target.select(); }} onChange={(e) => { put({ name: e.target.value }); setTyped({ ...typed, name: true }); setNameless(null); }} /></Field>
              <RoomField site={site} value={form.room} onChange={(room) => setForm((f) => ({ ...f, room }))} />
            </div>
            <div className={s.sizes}>
              <Field label="Units tall"><Stepper ref={size ? startHere : undefined} by="1 unit" wrong={wrong.units && why} value={rack.units} min={1} max={60} onChange={(units) => { put({ units }); setTyped({ ...typed, size: true }); }} /></Field>
              <Field label="Depth in cm"><Stepper by="5 cm" step={5} value={Math.round(rack.depth / 10)} min={15} max={140} onChange={(cm) => { put({ depth: cm * 10 }); setTyped({ ...typed, size: true }); }} /></Field>
              <div className={s.width}>
                <span className={s.label} aria-hidden="true">Width</span>
                <Segments label="Width" value={String(rack.inches)} onChange={(v) => put({ inches: v === '10' ? 10 : 19 })} options={[{ value: '19', label: '19 inch' }, { value: '10', label: '10 inch' }]} />
              </div>
              {/* These name a piece of gear, so they need more width than one small box has. */}
              {wrong.units && <p id={why} className={s.wrong} role="alert">{wrong.units}</p>}
              {wrong.inches && <p className={s.wrong} role="alert">{wrong.inches}</p>}
              {deep && <p className={s.deep} role="status">{deep}</p>}
            </div>
            {racks.some((r) => r.id !== rack.id) && <RackRow racks={racks} rack={rack} at={form.at} onChange={(at) => setForm((f) => ({ ...f, at }))} />}
            <div className={g.notes}><Field label="Notes" hint="Where the key is, or what to watch out for."><TextArea rows={2} maxLength={4000} value={rack.notes} onChange={(e) => put({ notes: e.target.value })} /></Field></div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
