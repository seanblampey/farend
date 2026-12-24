// Racks the sheet names that aren't in the record. Nobody knows how tall one is until somebody says so.
import type { NewRack } from '../../../../../shared/csv.ts';
import { count } from '../../../../../shared/words.ts';
import { Field, Select } from '../../../../ui/index.ts';
import { unbroken } from './columns.ts';
import s from './import.module.css';

/** The heights racks are sold in. */
const HEIGHTS = [4, 6, 9, 12, 15, 18, 20, 22, 24, 27, 32, 36, 37, 42, 45, 47, 48];
/** Only those with room for the highest unit in the sheet. */
const heights = (top: number): number[] => { const all = HEIGHTS.filter((h) => h >= top); return all.length ? all : [top]; };

export function NewRacks({ id, racks, onChange }: { id: string; racks: NewRack[]; onChange: (units: Record<string, number>) => void }) {
  const left = racks.filter((r) => r.units === null).length;
  const pick = (name: string, units: number | null) => onChange(Object.fromEntries(racks.map((r): [string, number | null] => [r.name, r.name === name ? units : r.units]).filter((x): x is [string, number] => x[1] !== null)));
  return (
    <section>
      <h3 id={id} tabIndex={-1}>{left ? count(left, 'rack isn’t in the record yet', 'racks aren’t in the record yet') : count(racks.length, 'new rack')}</h3>
      <p>Say how tall {racks.length === 1 ? 'it' : 'each one'} is, and it goes in with everything in its place. Otherwise its equipment goes in the room, with the name of the rack beside it.</p>
      <ul className={s.racks}>
        {racks.map((r) => (
          <li key={r.name}>
            <span><span className={s.device}>{r.name}</span><span className={s.said}>{unbroken(`${count(r.devices, 'device')}${r.top ? `, ${r.devices === 1 ? 'in' : 'the highest in'} unit ${r.top}` : ''}`)}</span></span>
            <Field label={`Height of ${r.name}`} hideLabel>
              <Select value={r.units ?? ''} onChange={(e) => pick(r.name, Number(e.target.value) || null)}>
                <option value="">Leave it out</option>
                {heights(r.top).map((h) => <option key={h} value={h}>{count(h, 'unit')} tall</option>)}
              </Select>
            </Field>
          </li>
        ))}
      </ul>
    </section>
  );
}
