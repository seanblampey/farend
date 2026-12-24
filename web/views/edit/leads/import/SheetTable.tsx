// The top of the sheet the way it looks in a spreadsheet, with a menu over each column that says what it holds.
import { useMemo } from 'react';
import type { About, Column, PlanOptions, Said } from '../../../../../shared/csv.ts';
import { count } from '../../../../../shared/words.ts';
import { Check, Segments, Select } from '../../../../ui/index.ts';
import { CHOICES, COLUMN_WORDS, nowHold } from './columns.ts';
import s from './import.module.css';
import type { Reading } from './reading.ts';

export function SheetTable({ reading: r, said = [], onChange }: { reading: Reading; /** What somebody has said about the columns so far. */ said?: Said; onChange: (x: PlanOptions) => void }) {
  const unused = r.columns.filter((c) => !c.as).length;
  const top = r.top || (r.first[0]?.n ?? 1);
  const choices = useMemo(() => (
    <>
      <option value="">Not used</option>
      {CHOICES[r.about].map((g) => <optgroup key={g.name} label={g.name}>{g.columns.map((c) => <option key={c} value={c}>{COLUMN_WORDS[c]}</option>)}</optgroup>)}
    </>
  ), [r.about]);
  return (
    <section>
      <h3>What each column is</h3>
      {unused > 0 && !r.stuck && <p>{count(unused, 'column isn’t', 'columns aren’t')} used. Say what {unused === 1 ? 'it holds' : 'one holds'} if Farend should read it.</p>}
      <div className={s.how}>
        <Segments<About> label="What there is one of on each row" value={r.about} onChange={(about) => onChange({ about, columns: undefined })} options={[{ value: 'cables', label: 'A cable on each row' }, { value: 'devices', label: 'A device on each row' }]} />
        <Check label={`Row ${top} holds the headings`} checked={r.top > 0} onChange={(e) => onChange({ headings: e.target.checked })} />
      </div>
      <div className={s.scroller} tabIndex={0} role="group" aria-label="The first rows of the sheet">
        <table className={s.grid}>
          <thead>
            <tr className={s.letters} aria-hidden="true"><td />{r.columns.map((c) => <td key={c.i} data-off={!c.as || undefined}>{c.letter}</td>)}</tr>
            <tr>
              <td className={s.corner} />
              {r.columns.map((c) => (
                <th key={c.i} scope="col" data-off={!c.as || undefined}>
                  <Select aria-label={`Column ${c.letter}${c.heading && `, ${c.heading}`}`} value={c.as ?? ''} onChange={(e) => onChange({ about: r.about, columns: nowHold(said, c.i, (e.target.value || null) as Column | null) })}>{choices}</Select>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.top > 0 && <tr className={s.heads}><th scope="row">{r.top}</th>{r.columns.map((c) => <td key={c.i} data-off={!c.as || undefined}>{c.heading}</td>)}</tr>}
            {r.first.map(({ n, cells }) => <tr key={n}><th scope="row">{n}</th>{r.columns.map((c) => <td key={c.i} data-off={!c.as || undefined}>{cells[c.i]}</td>)}</tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}
