// Adds equipment: choose it by looking at it, say where it goes, give it a name.
import { CircleCheck } from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { newId } from '../../../../shared/make.ts';
import type { Device, Site, Template } from '../../../../shared/schema.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import type { SiteState } from '../../../app/site-store.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Check, Dialog, StepsBack, say, useSteps } from '../../../ui/index.ts';
import type { GearEdit } from './GearWindow.tsx';
import { Describe } from './Describe.tsx';
import { DeviceForm } from './DeviceForm.tsx';
import { EquipmentPicker, type Looking } from './EquipmentPicker.tsx';
import { describe, fromTyped, type Answers } from './describe.ts';
import { catalogue, makersIn } from './catalogue.ts';
import { newDraft } from './draft.ts';
import { arrive, focusSlip } from './focus.ts';
import s from './gear.module.css';
import { Known } from './Known.tsx';
import { goingBy, putHere, waitingFor } from './known.ts';
import { suggestName } from './names.ts';
import { resettle, startPlace, toPlace, withRoom } from './place.ts';
import { sayAdded, sayEdit, toAdd, without, type Form } from './record.ts';
import { fitsAround, spotAfter, spotsIn } from './spots.ts';

type NewDevice = Extract<GearEdit, { type: 'device-new' }>;

export function AddEquipment({ edit, onClose }: { edit: NewDevice; onClose: () => void }) {
  const store = useSiteStore();
  const { backend } = useSession();
  const site = useSite((x) => x.site);
  const frame = useRef<HTMLDivElement>(null);
  const { at: step, go, before } = useSteps<'choose' | 'describe' | 'place'>('choose', () => arrive(() => frame.current));
  /** Somebody has typed or chosen something that isn't in the record yet. */
  const [filled, setFilled] = useState(false);
  const [answers, setAnswers] = useState<Answers | null>(null);
  /** The type drawn from those answers, so its answers can still be changed. */
  const [described, setDescribed] = useState('');
  const startedFrom = useRef('');
  const kept = useRef(new Set<string>());
  const [keep, setKeep] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [named, setNamed] = useState(false);
  const [id, setId] = useState(() => newId('d'));
  const [again, setAgain] = useState(false);
  /** The one that went in just before this, when several go in one after another. */
  const [last, setLast] = useState<{ form: Form; words: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const others = useMemo(() => without(site, id), [site, id]);
  const around = useMemo(() => withRoom(others, form?.choice.room), [others, form?.choice.room]);
  const only = useMemo(() => fitsPicked(site, edit.place), [site, edit.place]);

  const pick = useCallback((t: Template) => {
    const { site: now, rackId, selected } = store.getState();
    setForm((f) => (f
      ? { t, choice: resettle(now, f.choice, t), slips: {}, draft: { ...f.draft, kind: t.kind, watch: newDraft(t).watch } }
      : { t, choice: startPlace(now, t, { place: edit.place, racks: [rackId, rackOf(now, selected)] }), slips: {}, draft: newDraft(t) }));
    go('place');
  }, [store, edit.place, go]);
  const describeIt = ({ typed, kind }: Looking) => {
    const from = JSON.stringify([typed, kind]);
    // Coming back finds the answers as they were, unless something else was searched for in the meantime.
    if (!answers || from !== startedFrom.current) setAnswers(fromTyped(typed, kind, makersIn(catalogue(site, []))));
    startedFrom.current = from;
    go('describe');
  };
  const useAnswers = () => {
    if (!answers) return;
    const t = describe(answers, newId('t'));
    setDescribed(t.id);
    pick(t);
  };

  const name = form && !named ? suggestName(around, form.t, toPlace(form.choice) ?? { type: 'room', roomId: null, spot: '' }) : form?.draft.name ?? '';
  const shown = form && { ...form, draft: { ...form.draft, name } };

  const save = async () => {
    if (!shown || busy) return;
    const ready = toAdd(others, shown, id);
    if (ready.slips) { setForm({ ...shown, slips: ready.slips }); setNamed(true); focusSlip(() => frame.current); return; }
    const words = sayAdded(ready);
    setBusy(true);
    // With another to come the message is shown in here, where its Undo can be reached.
    const ok = await store.getState().change(ready.ops, again ? undefined : words);
    if (ok && keep && shown.t.id === described && !kept.current.has(described)) {
      kept.current.add(described);
      backend.saveEquipment(shown.t).catch((e: unknown) => { kept.current.delete(described); say(`It is in this site, but it couldn’t be kept for other sites. ${asBackendError(e).message}`, { tone: 'bad' }); });
    }
    setBusy(false);
    if (!ok) return;
    if (!again) { finish(id); return; }
    const { choice, draft, t } = shown;
    const spots = choice.where === 'rack' && choice.rackId ? spotsIn(store.getState().site, choice.rackId, t, choice.side) : [];
    setLast({ form: shown, words });
    setForm({ t, slips: {}, choice: { ...choice, spot: '', at: choice.at && choice.where === 'rack' ? spotAfter(spots, t, choice.at) : choice.at }, draft: { ...draft, ip: '', mac: '', notes: '' } });
    setNamed(false);
    setFilled(false);
    setId(newId('d'));
    arrive(() => frame.current);
  };
  const undo = async () => {
    if (!last) return;
    await store.getState().undo();
    // What was typed comes back too, so a slip can be put right rather than typed again.
    setForm(last.form);
    setNamed(true);
    setFilled(true);
    setLast(null);
    arrive(() => frame.current);
  };
  const show = (d: Device) => { onClose(); store.getState().select({ type: 'device', id: d.id }); };
  const put = async (d: Device) => {
    const now = store.getState().site;
    const ops = edit.place && !busy ? putHere(now, d, edit.place) : [];
    if (!ops.length) return;
    setBusy(true);
    const ok = await store.getState().change(ops, sayEdit(now, ops));
    setBusy(false);
    if (ok) finish(d.id);
  };
  /** What is in the record already, so that nobody adds it a second time. Its buttons close the window, so they stay away while something here is filled in. */
  const above = (typed: string, alone: boolean) => {
    const found = typed ? goingBy(site, typed, alone) : filled ? [] : waitingFor(site, edit.place);
    return found.length > 0 && <Known site={site} title={typed ? 'In the record already' : 'Not in a rack yet'} found={found} place={edit.place} {...(filled ? {} : { onShow: show, onPut: (d) => void put(d) })} />;
  };
  const finish = (added?: string) => {
    onClose();
    // While filling a rack in edit mode the picture stays put, so the next empty unit is still where it was.
    if (added && store.getState().mode !== 'edit') store.getState().select({ type: 'device', id: added });
  };

  // The keys matter. Without them a button that is being pressed can turn into the next step's submit button under the finger.
  const foot = step === 'choose' ? undefined
    : step === 'describe'
      ? (
        <div key="describe" className={s.foot}>
          <Button look="plain" onClick={() => go('choose')}>Back to the list</Button>
          <Button type="submit" look="main">Use this</Button>
        </div>
      )
      : (
        <div key="place" className={s.foot}>
          <div className={s.again}><Check checked={again} onChange={(e) => setAgain(e.target.checked)} label={<>Then <span className={s.rest}>add </span>another<span className={s.rest}> like it</span></>} /></div>
          <Button look="plain" className={last ? undefined : s.roomy} onClick={() => finish()}>{last ? 'Done' : 'Cancel'}</Button>
          <Button type="submit" look="main" busy={busy}>Add to the record</Button>
        </div>
      );
  return (
    <Dialog title="Add equipment" width={1120} keepOpen unsaved={filled} onClose={() => finish()} onSubmit={() => { if (step === 'place') void save(); else if (step === 'describe') useAnswers(); }} foot={foot}>
      <StepsBack {...before} />
      <div ref={frame} className={s.steps}>
        <div className={`${s.fill} ${s.withFoot}`} hidden={step !== 'choose'}><EquipmentPicker site={site} kind={edit.kind} only={only} onPick={pick} onDescribe={describeIt} above={above} /></div>
        {step === 'describe' && answers && <div className={s.fill}><Describe answers={answers} onChange={(a) => { setAnswers(a); setFilled(true); }} keep={keep} onKeep={setKeep} /></div>}
        {step === 'place' && shown && (
          <DeviceForm site={others} form={shown} show="few" other={shown.t.id === described ? 'Change the answers' : undefined} onChooseOther={() => go(shown.t.id === described ? 'describe' : 'choose')}
            onChange={({ draft, ...p }) => { setForm((f) => f && { ...f, ...p, draft: { ...f.draft, ...draft } }); if (draft?.name !== undefined) setNamed(true); if (draft || p.choice) setFilled(true); }}
            before={last && <p className={s.made} role="status"><CircleCheck size={17} aria-hidden="true" /><span>{last.words}</span><Button size="small" onClick={() => void undo()}>Undo</Button></p>} />
        )}
      </div>
    </Dialog>
  );
}

const rackOf = (site: Site, t: SiteState['selected']): string | null => {
  if (t?.type === 'rack') return t.id;
  const d: Device | undefined = t?.type === 'device' ? lookup(site).device.get(t.id) : t?.type === 'port' ? lookup(site).device.get(t.deviceId) : undefined;
  return d?.place.type === 'rack' ? d.place.rackId : null;
};

/** When someone picked an empty unit, only what goes in it is worth showing. */
function fitsPicked(site: Site, place: NewDevice['place']) {
  const rack = place?.type === 'rack' && lookup(site).rack.get(place.rackId);
  if (!place || place.type !== 'rack' || !rack) return undefined;
  const known = new Map<string, boolean>();
  const fits = (t: Template): boolean => {
    const size = [t.form, t.units, t.width, t.height].join('/');
    const hit = known.get(size) ?? fitsAround(site, place, t);
    known.set(size, hit);
    return hit;
  };
  // Nothing at all goes in a unit that is taken. Then the whole list is shown, and the closest free unit is offered.
  if (!LIBRARY.some(fits)) return undefined;
  return { says: `Showing what fits in unit ${place.u} of ${rack.name}${place.side === 'rear' ? ', at the back' : ''}.`, fits };
}
