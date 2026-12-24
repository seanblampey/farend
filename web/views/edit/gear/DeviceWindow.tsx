// Edits the details of one device: what it is, where it is, and everything written down about it.
import { useMemo, useRef, useState } from 'react';
import { movesTo, sayMoves } from '../../../../shared/carry.ts';
import { lookup, templateOf, whereIs } from '../../../../shared/lookup.ts';
import type { Device, Site, Template } from '../../../../shared/schema.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, StepsBack, useChanged } from '../../../ui/index.ts';
import { Gone } from '../leads/Gone.tsx';
import { DeviceForm } from './DeviceForm.tsx';
import { EquipmentPicker } from './EquipmentPicker.tsx';
import { draftOf } from './draft.ts';
import { arrive, focusSlip } from './focus.ts';
import s from './gear.module.css';
import { placeNow, resettle } from './place.ts';
import { sayEdit, toEdit, type Form } from './record.ts';

export function DeviceWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const site = useSite((x) => x.site);
  const device = lookup(site).device.get(id);
  // What it was when the window opened, so only this person's own changes are sent.
  const [before] = useState(device);
  if (!device || !before) return <Gone title="Edit the details" what="device" onClose={onClose} />;
  return <Editor site={site} before={before} onClose={onClose} />;
}

function Editor({ site, before, onClose }: { site: Site; before: Device; onClose: () => void }) {
  const store = useSiteStore();
  const frame = useRef<HTMLDivElement>(null);
  const was = useMemo(() => templateOf(site, before), [site, before]);
  const [form, setForm] = useState<Form>(() => ({ t: was, choice: placeNow(site, before, was), draft: draftOf(before), slips: {} }));
  const changed = useChanged([form.t.id, form.choice, form.draft]);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const cables = useMemo(() => (form.t.id === before.templateId ? null : sayMoves(site, before, form.t, movesTo(site, before, form.t))), [site, before, form.t]);

  const show = (list: boolean) => { setChoosing(list); arrive(() => frame.current); };
  const pick = (t: Template) => {
    // The kind goes along with the equipment, unless someone has already said it is something else.
    const next: Form = { t, choice: resettle(site, form.choice, t, before.id), slips: {}, draft: { ...form.draft, kind: form.draft.kind === form.t.kind ? t.kind : form.draft.kind } };
    // Says straight away when cables would be left with nowhere to plug in, rather than after everything else is filled in.
    const ready = toEdit(site, next, before);
    setForm({ ...next, slips: ready.slips?.equipment ? { equipment: ready.slips.equipment } : {} });
    show(false);
  };
  const save = async () => {
    if (busy || choosing) return;
    const ready = toEdit(site, form, before);
    if (ready.slips) { setForm({ ...form, slips: ready.slips }); focusSlip(() => frame.current); return; }
    if (!ready.ops.length) { onClose(); return; }
    setBusy(true);
    const ok = await store.getState().change(ready.ops, sayEdit(site, ready.ops));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={`Edit ${before.name}`} width={1120} keepOpen unsaved={changed} onClose={onClose} onSubmit={() => void save()}
      foot={choosing
        ? <Button key="keep" look="plain" onClick={() => show(false)}>Keep {form.t.model}</Button>
        : <><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Save changes</Button></>}>
      <StepsBack count={choosing ? 1 : 0} onBack={() => show(false)} />
      <div ref={frame} className={s.steps}>
        {choosing && <div className={s.fill}><EquipmentPicker site={site} kind={form.draft.kind} current={form.t.id} onPick={pick} /></div>}
        <div className={s.steps} hidden={choosing}>
          <DeviceForm site={site} form={form} self={before.id} show="all" cables={cables} whereNow={whereIs(site, before)} onChooseOther={() => show(true)}
            onChange={({ draft, ...p }) => setForm((f) => ({ ...f, ...p, draft: { ...f.draft, ...draft } }))} />
        </div>
      </div>
    </Dialog>
  );
}
