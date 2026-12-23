// The facts about a lead: its label, type, length and colour. Shared by the window that connects one and the one that edits it.
import type { ReactNode } from 'react';
import { usualColour } from '../../../../shared/joins.ts';
import type { CableKind } from '../../../../shared/schema.ts';
import { CABLE_KINDS, JACKETS, jacketName } from '../../../../shared/words.ts';
import { Field, Select, TextInput } from '../../../ui/index.ts';
import { suits } from './ends.ts';
import { aLead } from './fields.ts';
import s from './fields.module.css';
import { Suggest } from './Suggest.tsx';

type Props = {
  kind: CableKind;
  onKind: (k: CableKind) => void;
  /** What most people would use between these two ends. */
  usual: CableKind;
  color: string;
  onColor: (hex: string) => void;
  label: string;
  onLabel: (text: string) => void;
  /** The next label in this site's pattern, or ''. */
  suggest: string;
  length: string;
  onLength: (text: string) => void;
  lengthError: string;
  /** Anything else about it, under the colours. */
  children?: ReactNode;
};

export function LeadFields({ kind, onKind, usual, color, onColor, label, onLabel, suggest, length, onLength, lengthError, children }: Props) {
  const normal = usualColour(kind);
  return (
    <div className={s.fields}>
      <div className={s.label}>
        <Field label="Label"><TextInput className="num" maxLength={60} value={label} onChange={(e) => onLabel(e.target.value)} placeholder="Nothing printed on it" data-arrive /></Field>
        {suggest && suggest !== label.trim() && <Suggest offer="Use the next one here," words={suggest} onUse={onLabel} />}
      </div>
      <Field label="Type" hint={suits(kind, usual) ? undefined : `Most people would use ${aLead(usual)} between these two.`}>
        <Select value={kind} onChange={(e) => onKind(e.target.value as CableKind)}>{(Object.keys(CABLE_KINDS) as CableKind[]).map((k) => <option key={k} value={k}>{CABLE_KINDS[k]}</option>)}</Select>
      </Field>
      <Field label="Length in metres" error={lengthError}><TextInput className="num" inputMode="decimal" value={length} onChange={(e) => onLength(e.target.value)} placeholder="Not measured" /></Field>
      <JacketPicker value={color} onChange={onColor} hint={normal && normal !== color ? `This type is usually ${jacketName(normal).toLowerCase()}.` : ''} />
      {children}
    </div>
  );
}

/** Every colour leads come in, each shown as a piece of one. */
function JacketPicker({ value, onChange, hint }: { value: string; onChange: (hex: string) => void; hint: string }) {
  const own = value.toLowerCase();
  // A colour from an import may not be one that leads are sold in, so it stays on offer as it is.
  const all: { name: string; hex: string }[] = JACKETS.some((j) => j.hex === own) ? [...JACKETS] : [...JACKETS, { name: jacketName(own), hex: own }];
  return (
    <fieldset className={s.jackets}>
      <legend>Colour</legend>
      <div>
        {all.map((j) => (
          <label key={j.hex}>
            <input type="radio" name="jacket" checked={j.hex === own} onChange={() => onChange(j.hex)} />
            <span className={s.piece} style={{ background: j.hex }} /><span>{j.name}</span>
          </label>
        ))}
      </div>
      {hint && <p>{hint}</p>}
    </fieldset>
  );
}
