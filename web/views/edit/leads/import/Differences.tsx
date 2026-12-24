// Where the sheet and the record don't agree, and which of the two is right.
import type { Difference, PlanOptions } from '../../../../../shared/csv.ts';
import { capital, count } from '../../../../../shared/words.ts';
import { Segments } from '../../../../ui/index.ts';
import { Some } from '../Some.tsx';
import { factWords } from './columns.ts';
import s from './import.module.css';
import type { Reading } from './reading.ts';

export function Differences({ id, reading: { differs, keep }, flip = [], onChange }: { id: string; reading: Pick<Reading, 'differs' | 'keep'>; flip?: string[]; onChange: (x: PlanOptions) => void }) {
  const fromSheet = differs.filter((d) => d.use).length;
  const all = !fromSheet ? 'record' : fromSheet === differs.length ? 'sheet' : null;
  const turn = (id: string) => onChange({ keep, flip: flip.includes(id) ? flip.filter((x) => x !== id) : [...flip, id] });
  return (
    <section>
      <h3 id={id} tabIndex={-1}>{count(differs.length, 'difference')} from the record</h3>
      <p>Pick the one that is right. Whatever the record doesn’t know yet is filled in either way, and an empty cell never rubs anything out.</p>
      {differs.length > 1 && (
        <div className={s.how}>
          <Segments label="For all of them" value={all} onChange={(keep) => onChange({ keep, flip: [] })} options={[{ value: 'record', label: 'Keep all of the record' }, { value: 'sheet', label: 'Use all of the sheet' }]} />
        </div>
      )}
      <Some of={differs} first={6} className={s.differs} what="differences">{(d) => <Choice key={d.id} of={d} onTurn={() => turn(d.id)} />}</Some>
    </section>
  );
}

function Choice({ of: d, onTurn }: { of: Difference; onTurn: () => void }) {
  const side = (words: string, from: string, on: boolean) => (
    <label data-on={on || undefined}><input type="radio" name={d.id} checked={on} onChange={onTurn} /><span><span className={s.value}>{words || 'Nothing'}</span><span className={s.said}>{from}</span></span></label>
  );
  return (
    <li tabIndex={-1}>
      <div className={s.choice} role="radiogroup" aria-label={`${d.device}, ${factWords(d.fact)}`}>
        <div><span className={s.device}>{d.device}</span><span className={s.said}>{capital(factWords(d.fact))}</span></div>
        {side(d.was, 'In the record', !d.use)}
        {side(d.now, `In the sheet, row ${d.row}`, d.use)}
      </div>
    </li>
  );
}
