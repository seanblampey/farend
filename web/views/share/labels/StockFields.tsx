// What the labels are printed on: a sheet from the shop, one somebody measured, or tape.
import { Field, Segments, Select } from '../../../ui/index.ts';
import { NumberInput } from '../NumberInput.tsx';
import type { LabelHabits } from '../remember.ts';
import s from '../share.module.css';
import { STOCK, TAPES, describeGrid, gridProblem, type Grid } from './stock.ts';

type Props = { habits: LabelHabits; onChange: (p: Partial<LabelHabits>) => void };

export function StockFields({ habits, onChange }: Props) {
  const own = habits.own;
  const setOwn = (p: Partial<Grid>) => onChange({ own: { ...own, ...p } });
  const size = (key: 'width' | 'height' | 'left' | 'top' | 'gapX' | 'gapY', label: string) => <Field label={label}><NumberInput value={own[key]} min={0} max={400} step={0.1} onChange={(n) => setOwn({ [key]: n })} /></Field>;
  const problem = gridProblem(own);
  return (
    <>
      <Field label="Printed on" hint={habits.stock === 'tape' || habits.stock === 'own' ? undefined : 'The number is on the packet. Other makers sell the same sizes, so go by the size if yours has another number.'}>
        <Select value={habits.stock} onChange={(e) => onChange({ stock: e.target.value, startAt: 1 })}>
          {(['a4', 'letter'] as const).map((paper) => (
            <optgroup key={paper} label={paper === 'a4' ? 'A4 sheets' : 'Letter sheets'}>
              {STOCK.filter((x) => x.grid.paper === paper).map((x) => <option key={x.id} value={x.id}>{x.code}, {describeGrid(x.grid)}</option>)}
            </optgroup>
          ))}
          <optgroup label="Something else"><option value="tape">Tape in a label maker</option><option value="own">A sheet I measured</option></optgroup>
        </Select>
      </Field>
      {habits.stock === 'tape' && (
        <div className={s.pair}>
          <Field label="Tape width"><Select value={habits.tape} onChange={(e) => onChange({ tape: Number(e.target.value) })}>{TAPES.map((t) => <option key={t} value={t}>{t} mm</option>)}</Select></Field>
          <Field label="Length of each">
            <Select value={habits.pieceLength ?? ''} onChange={(e) => onChange({ pieceLength: e.target.value ? Number(e.target.value) : null })}>
              <option value="">As long as needed</option>{[30, 40, 50, 60, 80, 100, 120, 150].map((n) => <option key={n} value={n}>{n} mm</option>)}
            </Select>
          </Field>
        </div>
      )}
      {habits.stock === 'own' && (
        <fieldset className={s.group}>
          <legend>Measurements in millimetres</legend>
          <Segments label="Paper" value={own.paper} onChange={(paper) => setOwn({ paper })} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }]} />
          <div className={s.pair}>
            <Field label="Labels across"><NumberInput value={own.across} min={1} max={60} onChange={(across) => setOwn({ across })} /></Field>
            <Field label="Labels down"><NumberInput value={own.down} min={1} max={60} onChange={(down) => setOwn({ down })} /></Field>
            {size('width', 'Label width')}{size('height', 'Label height')}
            {size('left', 'Left edge to label')}{size('top', 'Top edge to label')}
            {size('gapX', 'Gap across')}{size('gapY', 'Gap down')}
          </div>
          {problem && <p className={s.wrong}>{problem}</p>}
        </fieldset>
      )}
    </>
  );
}
