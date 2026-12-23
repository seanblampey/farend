// Choosing which switch to try a login on: one that is known here, or an address typed by hand.
import { useRef, useState, type RefObject } from 'react';
import { useSite } from '../../../app/site.tsx';
import { Field, Select, TextInput } from '../../../ui/index.ts';
import { isPaste } from './address.ts';
import { switchesOn, type Spot } from './found.ts';
import { tidySwitch } from './snmp.ts';

const OTHER = 'other';
const NONE = 'none';

export type Picked = {
  spots: Spot[];
  /** It is fine not to try it on anything. */
  optional: boolean;
  pick: string;
  typed: string;
  setPick: (v: string) => void;
  setTyped: (v: string) => void;
  /** The address to try, or '' for none. */
  on: string;
  /** What to call it in a sentence. */
  called: string;
  /** What is wrong with the address that was typed, or ''. */
  problem: string;
  /** Can it go ahead? If not, the box says why. */
  check: () => boolean;
  /** What the box is saying, or ''. */
  error: string;
  box: RefObject<HTMLInputElement | null>;
};

export function useSwitchPicker(optional = false): Picked {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const [spots] = useState(() => switchesOn(site, live)); // a list that moves while someone is choosing is no help
  const [pick, setPick] = useState(spots[0]?.ip ?? OTHER);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const spot = spots.find((x) => x.ip === pick);
  const isNone = pick === NONE || (optional && !spots.length && !typed.trim());
  const { value, problem } = spot || isNone ? { value: spot?.ip ?? '', problem: '' } : tidySwitch(typed);
  const on = problem ? '' : value;
  return {
    spots, optional, pick, typed, on, called: spot?.name || on, problem, error, box,
    setPick: (v) => { setPick(v); setError(''); },
    setTyped: (v) => { setTyped(v); setError(''); },
    check: () => { setError(problem); if (!spot && on) setTyped(on); return !problem; },
  };
}

export function SwitchPicker({ picked: p, label, disabled }: { picked: Picked; label: string; disabled?: boolean }) {
  const box = (
    <TextInput ref={p.box} name="switch" value={p.typed} disabled={disabled} inputMode="url" autoCapitalize="off" spellCheck={false} placeholder="10.0.0.2" className="num"
      onChange={(e) => { const tidy = tidySwitch(e.target.value); p.setTyped(isPaste(e) && !tidy.problem ? tidy.value : e.target.value); }} onBlur={() => { if (p.on) p.setTyped(p.on); }} />
  );
  if (!p.spots.length) return <Field label={label} error={p.error} hint={p.optional ? 'The address of any switch that has it. Leave this empty to save it without trying it.' : 'The address of any switch that has this login.'}>{box}</Field>;
  return (
    <>
      <Field label={label}>
        <Select value={p.pick} disabled={disabled} onChange={(e) => p.setPick(e.target.value)}>
          {p.spots.map((x) => <option key={x.ip} value={x.ip}>{x.name ? `${x.name}, ${x.ip}` : x.ip}</option>)}
          <option value={OTHER}>Another address</option>
          {p.optional && <option value={NONE}>Nothing yet, just save it</option>}
        </Select>
      </Field>
      {p.pick === OTHER && <Field label="The switch’s address" error={p.error}>{box}</Field>}
    </>
  );
}
