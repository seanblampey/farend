// One device, laid out the way people think about it: what it is across the top, where it goes, and its details.
import { useRef, useState, type ReactNode } from 'react';
import type { Site } from '../../../../shared/schema.ts';
import { Button } from '../../../ui/index.ts';
import { DeviceFields } from './DeviceFields.tsx';
import { EquipmentStrip } from './EquipmentStrip.tsx';
import { PlaceField } from './PlaceField.tsx';
import type { Draft } from './draft.ts';
import { soon } from './focus.ts';
import s from './gear.module.css';
import type { Form } from './record.ts';

type DeviceFormProps = {
  /** Without the device being added, if it is already on its way. */
  site: Site;
  form: Form;
  onChange: (p: Partial<Omit<Form, 'draft'>> & { draft?: Partial<Draft> }) => void;
  onChooseOther: () => void;
  /** What the button for that says, if not 'Choose something else'. */
  other?: string;
  /** 'few' to add something quickly, 'found' to check what the network said, 'all' to edit everything. */
  show: 'few' | 'found' | 'all';
  /** The device being edited. */
  self?: string;
  /** Said about the equipment, in place of its ports and size. */
  about?: ReactNode;
  /** What becomes of its cables, once the equipment is different. */
  cables?: string | null;
  /** Where it is now, in words. On a phone that is all there is until someone wants to move it. */
  whereNow?: string;
  /** Said over the details, and on a phone over everything. */
  before?: ReactNode;
  /** Goes above the notes. */
  after?: ReactNode;
};

export function DeviceForm({ site, form, onChange, onChooseOther, other, show, self, about, cables, whereNow, before, after }: DeviceFormProps) {
  const [moving, setMoving] = useState(!whereNow);
  const left = useRef<HTMLDivElement>(null);
  const move = () => { setMoving(true); soon(() => left.current?.querySelector<HTMLElement>('input:checked')?.focus({ preventScroll: true })); };
  const { t, choice, draft, slips } = form;
  return (
    <div className={`${s.fill} ${s.two}`} data-from-top="">
      {before && <div className={s.said}>{before}</div>}
      <EquipmentStrip template={t} about={about} note={cables} other={other} onChange={onChooseOther} error={slips.equipment} />
      {whereNow && !moving && !slips.place && <div className={s.whereNow}><p><b>Where it is</b> <span>{whereNow}</span></p><Button onClick={move}>Move it</Button></div>}
      <div ref={left} className={s.left} data-shut={(!moving && !slips.place) || undefined}>
        <PlaceField site={site} template={t} value={choice} name={draft.name.trim()} self={self} error={slips.place} onChange={(c) => onChange({ choice: c, slips: { ...slips, place: undefined } })} />
      </div>
      <div className={s.right} data-from-top="">
        <DeviceFields site={site} template={t} draft={draft} slips={slips} self={self} show={show} onChange={(p) => onChange({ draft: p })} onSlips={(x) => onChange({ slips: x })} after={after} />
      </div>
    </div>
  );
}
