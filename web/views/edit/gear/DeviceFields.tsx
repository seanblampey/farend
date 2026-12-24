// The details of one device. Adding asks for the few that matter most, editing shows them all.
import { useState, type ReactNode } from 'react';
import { canAnswer, whereIs } from '../../../../shared/lookup.ts';
import type { DeviceKind, Site, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../../shared/words.ts';
import { Check, Field, Select, TextArea, TextInput, startHere } from '../../../ui/index.ts';
import { FAMILIES } from './catalogue.ts';
import { alsoHas } from './checks.ts';
import { readField, type Draft, type Slips } from './draft.ts';
import s from './gear.module.css';
import { goingBy } from './known.ts';

type DeviceFieldsProps = {
  site: Site;
  template: Template;
  draft: Draft;
  onChange: (p: Partial<Draft>) => void;
  slips: Slips;
  onSlips: (s: Slips) => void;
  /** The device being edited, so its own address isn't called a double. */
  self?: string;
  show: 'few' | 'found' | 'all';
  /** Goes above the notes. */
  after?: ReactNode;
};
type TextKey = Exclude<keyof Draft, 'kind' | 'watch'>;

const FAMILY_NAMES = ['On the network', 'Servers and power', 'Rack fittings', 'Out in the building'];

/** Every kind of device, in the same order and families as the equipment picker. */
export const KindSelect = ({ value, onChange, ...wired }: { value: DeviceKind; onChange: (k: DeviceKind) => void; 'data-arrive'?: string }) => (
  <Select value={value} onChange={(e) => onChange(e.target.value as DeviceKind)} {...wired}>
    {FAMILIES.map((f, i) => <optgroup key={f[0]} label={FAMILY_NAMES[i]}>{f.map((k) => <option key={k} value={k}>{DEVICE_KINDS[k].one}</option>)}</optgroup>)}
  </Select>
);

export function DeviceFields({ site, template, draft: d, onChange, slips, onSlips, self = '', show, after }: DeviceFieldsProps) {
  const all = show === 'all';
  const [atFirst] = useState(d);
  // An address that was there when the window opened still counts while someone empties the field, or the field would go from under their hands.
  const networked = canAnswer({ kind: d.kind, ip: d.ip || atFirst.ip, mac: d.mac || atFirst.mac }, template);
  const text = (key: TextKey) => ({
    value: d[key],
    onChange: (e: { target: { value: string } }) => { onChange({ [key]: e.target.value }); if (slips[key]) onSlips({ ...slips, [key]: undefined }); },
    onBlur: () => {
      const { value, error } = readField(key, d[key]);
      if (value !== d[key]) onChange({ [key]: value });
      if (error && value) onSlips({ ...slips, [key]: error }); // an empty name is only a slip once someone tries to save it
    },
  });
  const twin = (field: 'ip' | 'mac', what: string): string | undefined => {
    const other = alsoHas(site, field, d[field], self);
    return other ? `${other.name} is down as having this ${what} too.` : undefined;
  };
  // Two things may well go by one name, so this only points it out. Where that was so before the window opened there is nothing new to say.
  const same = !self || d.name !== atFirst.name ? goingBy(site, d.name, false).find((x) => x.id !== self) : undefined;
  const isPlaced = same && (same.place.type === 'rack' || same.place.roomId);
  const name = <Field label="Name" error={slips.name} hint={same && `There is already a device called that${isPlaced ? `, in ${whereIs(site, same)}` : ''}.`}><TextInput ref={startHere} data-arrive="" maxLength={120} spellCheck={false} {...text('name')} /></Field>;
  return (
    <div className={s.details}>
      {show === 'few' ? name : <div className={s.uneven}>{name}<Field label="Kind" error={slips.kind}><KindSelect value={d.kind} onChange={(kind) => { onChange({ kind }); if (slips.kind) onSlips({ ...slips, kind: undefined }); }} /></Field></div>}
      {networked && (
        <div className={s.pair}>
          <Field label="IP address" error={slips.ip} hint={twin('ip', 'address')}><TextInput className="num" inputMode="url" spellCheck={false} autoCapitalize="none" maxLength={80} {...text('ip')} /></Field>
          <Field label="Hardware address (MAC)" error={slips.mac} hint={twin('mac', 'MAC')}><TextInput className="num" spellCheck={false} autoCapitalize="none" maxLength={60} {...text('mac')} /></Field>
        </div>
      )}
      {all && networked && (
        <div className={s.pair}>
          <Field label="Network name"><TextInput spellCheck={false} autoCapitalize="none" maxLength={160} {...text('hostname')} /></Field>
          <Field label="Link to its page" error={slips.link}><TextInput type="url" spellCheck={false} autoCapitalize="none" maxLength={300} {...text('link')} /></Field>
        </div>
      )}
      {all && (
        <div className={networked ? s.trio : s.pair}>
          <Field label="Serial number"><TextInput className="num" spellCheck={false} maxLength={160} {...text('serial')} /></Field>
          {networked && <Field label="Firmware"><TextInput className="num" spellCheck={false} maxLength={160} {...text('firmware')} /></Field>}
          <Field label="Asset number"><TextInput className="num" spellCheck={false} maxLength={160} {...text('asset')} /></Field>
        </div>
      )}
      {(networked || after) && (
        <div className={s.checks}>
          {networked && <Check label="Say so when it goes quiet" hint={all ? undefined : 'Farend keeps an eye on it and says when it stops answering.'} checked={d.watch} onChange={(e) => onChange({ watch: e.target.checked })} />}
          {after}
        </div>
      )}
      <div className={s.notes}><Field label="Notes" hint="Anything the next person should know before they touch it."><TextArea rows={3} maxLength={4000} {...text('notes')} /></Field></div>
    </div>
  );
}
