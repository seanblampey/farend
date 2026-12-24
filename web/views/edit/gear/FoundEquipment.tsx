// Puts something found on the network in the record. Everything it said about itself is filled in, so this is one screen to check.
import { useMemo, useRef, useState } from 'react';
import { describeEnd } from '../../../../shared/lookup.ts';
import { newId } from '../../../../shared/make.ts';
import type { Template } from '../../../../shared/schema.ts';
import { useSite, useSiteStore, useSuggestions } from '../../../app/site.tsx';
import { Button, Check, Dialog, Fact, Facts, StepsBack, useChanged } from '../../../ui/index.ts';
import { DeviceForm } from './DeviceForm.tsx';
import { EquipmentPicker } from './EquipmentPicker.tsx';
import { newDraft, watchFrom } from './draft.ts';
import { arrive, focusSlip } from './focus.ts';
import { provenCable, type Found } from './found.ts';
import s from './gear.module.css';
import { suggestName } from './names.ts';
import { resettle, startPlace, toPlace, withRoom } from './place.ts';
import { toAdd, without, type Form } from './record.ts';

export function FoundEquipment({ found, onClose }: { found: Found; onClose: () => void }) {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const suggested = useSuggestions();
  const frame = useRef<HTMLDivElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [id] = useState(() => newId('d'));
  const [form, setForm] = useState<Form>(() => ({
    t: found.template, choice: startPlace(site, found.template, { racks: [store.getState().rackId], kind: found.fields.kind }), slips: {},
    draft: { ...newDraft(found.template), ...found.fields, name: found.name, watch: watchFrom(found.fields.kind, found.template) },
  }));
  const changed = useChanged([form.t.id, form.choice, form.draft]);
  const [named, setNamed] = useState(!!found.name);
  const [connect, setConnect] = useState(true);
  const [busy, setBusy] = useState(false);
  const others = useMemo(() => without(site, id), [site, id]);
  const around = useMemo(() => withRoom(others, form.choice.room), [others, form.choice.room]);
  const cable = useMemo(() => provenCable(suggested, found.host.key, id, form.t), [suggested, found.host.key, id, form.t]);
  const plug = cable && [cable.a, cable.b].find((e) => !(e.type === 'port' && e.deviceId === id));

  const name = named ? form.draft.name : suggestName(around, form.t, toPlace(form.choice) ?? { type: 'room', roomId: null, spot: '' }, form.draft.kind);
  const shown = { ...form, draft: { ...form.draft, name } };

  const pick = (t: Template) => {
    // What the network took it for still stands, unless it is now plainly something else.
    setForm((f) => ({ ...f, t, choice: resettle(others, f.choice, t), slips: {}, draft: { ...f.draft, kind: t.kind === 'other' ? f.draft.kind : t.kind } }));
    show(false);
  };
  const show = (list: boolean) => { setChoosing(list); arrive(() => frame.current); };
  const save = async () => {
    if (busy || choosing) return;
    const ready = toAdd(others, shown, id, connect ? cable : null);
    if (ready.slips) { setForm({ ...shown, slips: ready.slips }); setNamed(true); focusSlip(() => frame.current); return; }
    setBusy(true);
    const ok = await store.getState().change(ready.ops, `${ready.name} added to the record`);
    setBusy(false);
    if (!ok) return;
    onClose();
    if (store.getState().mode !== 'edit') store.getState().select({ type: 'device', id });
  };
  const { hostname, serial, firmware, link } = found.fields;
  return (
    <Dialog title="Add to the record" width={1120} keepOpen unsaved={changed} onClose={onClose} onSubmit={() => void save()}
      foot={choosing
        ? <Button key="keep" look="plain" onClick={() => show(false)}>Keep {form.t.model}</Button>
        : <><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Add to the record</Button></>}>
      <StepsBack count={choosing ? 1 : 0} onBack={() => show(false)} />
      <div ref={frame} className={s.steps}>
        {choosing && <div className={s.fill}><EquipmentPicker site={site} kind={form.draft.kind} current={form.t.id} onPick={pick} /></div>}
        <div className={s.steps} hidden={choosing}>
          <DeviceForm site={others} form={shown} show="found" about={form.t.id === found.template.id ? found.about : undefined} onChooseOther={() => show(true)}
            onChange={({ draft, ...p }) => { setForm((f) => ({ ...f, ...p, draft: { ...f.draft, ...draft } })); if (draft?.name !== undefined) setNamed(true); }}
            after={(
              <>
                {plug && <Check label={`Connect it to ${describeEnd(site, plug)} as well`} hint="The switch says it is plugged in there." checked={connect} onChange={(e) => setConnect(e.target.checked)} />}
                {(hostname || serial || firmware || link) && (
                  <div className={s.alsoKnown}>
                    <h4>It also goes in with</h4>
                    <Facts><Fact name="Network name">{hostname}</Fact><Fact name="Serial number">{serial && <span className="num">{serial}</span>}</Fact><Fact name="Firmware">{firmware && <span className="num">{firmware}</span>}</Fact><Fact name="Its page">{link}</Fact></Facts>
                  </div>
                )}
              </>
            )} />
        </div>
      </div>
    </Dialog>
  );
}
