// The facts about a lead: its label, type, length and colour. Shared by the window that connects one and the one that edits it.
import type { ReactNode } from 'react';
import { usualColour, type KnownKind } from '../../../../shared/joins.ts';
import type { CableKind } from '../../../../shared/schema.ts';
import { CABLE_KINDS, JACKETS, aLead, isUsualJacket, jacketName } from '../../../../shared/words.ts';
import { Field, Select, TextInput } from '../../../ui/index.ts';
import { suits } from './ends.ts';
import s from './fields.module.css';
import { Suggest } from './Suggest.tsx';

type Props = {
  kind: CableKind;
  onKind: (k: CableKind) => void;
  /** What most people would use between these two ends. */
  usual: KnownKind;
  /** null when nobody has said. */
  color: string | null;
  onColor: (hex: string | null) => void;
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

const KNOWN = (Object.keys(CABLE_KINDS) as CableKind[]).filter((k) => k !== 'unknown');

export function LeadFields({ kind, onKind, usual, color, onColor, label, onLabel, suggest, length, onLength, lengthError, children }: Props) {
  const normal = usualColour(kind);
  // Worth a word when the type makes no sense, or when nobody has said and the sockets give a good idea of it.
  const advise = !suits(kind, usual) || (kind === 'unknown' && usual !== 'other');
  return (
    <div className={s.fields}>
      <div className={s.label}>
        <Field label="Label"><TextInput className="num" maxLength={60} value={label} onChange={(e) => onLabel(e.target.value)} placeholder="Nothing printed on it" data-arrive /></Field>
        {suggest && suggest !== label.trim() && <Suggest offer="Use the next one here," words={suggest} onUse={onLabel} />}
      </div>
      <Field label="Type" hint={advise ? `Most people would use ${aLead(usual)} here.` : undefined}>
        <Select value={kind} onChange={(e) => onKind(e.target.value as CableKind)}>
          <option value="unknown">{CABLE_KINDS.unknown}</option>
          {KNOWN.map((k) => <option key={k} value={k}>{CABLE_KINDS[k]}</option>)}
        </Select>
      </Field>
      <Field label="Length in metres" error={lengthError}><TextInput className="num" inputMode="decimal" value={length} onChange={(e) => onLength(e.target.value)} placeholder="Not measured" /></Field>
      <JacketPicker value={color} onChange={onColor} hint={normal && normal !== color ? `This type is usually ${jacketName(normal).toLowerCase()}.` : ''} />
      {children}
    </div>
  );
}

/** Every colour leads come in, each shown as a piece of one. Leaving it open comes first, because that is how a new lead starts. */
function JacketPicker({ value, onChange, hint }: { value: string | null; onChange: (hex: string | null) => void; hint: string }) {
  const own = value && value.toLowerCase();
  const all: { name: string; hex: string | null }[] = [{ name: jacketName(null), hex: null }, ...JACKETS];
  // An import can bring a shade of its own, and that stays on offer as it is: 'Another green'.
  if (own && !isUsualJacket(own)) all.push({ name: `Another ${jacketName(own).toLowerCase()}`, hex: own });
  return (
    <fieldset className={s.jackets}>
      <legend>Colour</legend>
      <div>
        {all.map((j) => (
          <label key={j.hex}>
            <input type="radio" name="jacket" checked={j.hex === own} onChange={() => onChange(j.hex)} />
            <span className={s.piece} data-unsaid={j.hex === null || undefined} style={{ background: j.hex ?? undefined }} /><span>{j.name}</span>
          </label>
        ))}
      </div>
      {hint && <p>{hint}</p>}
    </fieldset>
  );
}
