// The second step: what the sheet would do, before anything is saved.
import { useId } from 'react';
import { DEVICE_KINDS, count, listOf } from '../../../../../shared/words.ts';
import { Button, DeviceIcon, Select } from '../../../../ui/index.ts';
import { Some } from '../Some.tsx';
import { bringIntoView, useArrive } from '../useArrive.ts';
import { unbroken } from './columns.ts';
import { Differences } from './Differences.tsx';
import s from './import.module.css';
import { NewLeads } from './NewLeads.tsx';
import { NewRacks } from './NewRacks.tsx';
import { willHappen, type Reading } from './reading.ts';
import { ADVICE } from './sheet-file.ts';
import { SheetTable } from './SheetTable.tsx';
import type { SheetState } from './useSheet.ts';

export function Preview({ name, state, onOther }: { name: string; state: SheetState; onOther: () => void }) {
  const box = useArrive<HTMLDivElement>();
  const id = useId();
  const { reading: r, why, sheets, sheet, options, change } = state;
  const { main, also } = r ? willHappen(r) : { main: 'This sheet can’t be read', also: why ? ADVICE[why] : '' };
  const show = r && !r.stuck ? r : null;
  const [racks, differs, problems] = [show?.racks.filter((x) => x.units === null).length ?? 0, show?.differs.length ?? 0, show?.problems.length ?? 0];
  const jump = (to: string) => { const el = document.getElementById(`${id}${to}`); if (el) { el.focus({ preventScroll: true }); bringIntoView(el, 'start'); } };
  const Jump = ({ to, children }: { to: string; children: string }) => <Button size="small" onClick={() => jump(to)}>{children}</Button>;
  return (
    <div ref={box} className={s.preview}>
      <header className={s.top}>
        <div>
          <p className={s.name}>{name}</p>
          <h3 tabIndex={-1} data-arrive data-arrive-touch aria-live="polite">{unbroken(main)}</h3>
          {also && <p>{unbroken(also)}</p>}
          {r && r.stopsAt !== null && <p>That is as much as can go in at once, so it stops at row {(r.stopsAt - 1).toLocaleString('en-AU')}. The rest comes straight after.</p>}
          {r?.remarks.map((x) => <p key={x}>{unbroken(x)}</p>)}
        </div>
        <Button size="small" onClick={onOther}>Use a different one</Button>
      </header>
      {(sheets.length > 1 || racks + differs + problems > 0) && (
        <div className={s.which}>
          {sheets.length > 1 && <label>Sheet<Select value={sheet} onChange={(e) => state.pick(Number(e.target.value))}>{inTurn(sheets).map((x) => <option key={x.i} value={x.i}>{x.name}{x.hidden ? ' (hidden)' : ''}</option>)}</Select></label>}
          {racks > 0 && <Jump to="racks">{count(racks, 'rack to make', 'racks to make')}</Jump>}
          {differs > 0 && <Jump to="differs">{count(differs, 'difference')}</Jump>}
          {problems > 0 && <Jump to="problems">{count(problems, 'row to look at', 'rows to look at')}</Jump>}
        </div>
      )}

      {r && r.stuck !== 'empty' && <SheetTable reading={r} said={options.columns} onChange={change} />}
      {show && show.racks.length > 0 && <NewRacks id={`${id}racks`} racks={show.racks} onChange={(units) => change({ racks: units })} />}
      {show && show.differs.length > 0 && <Differences id={`${id}differs`} reading={show} flip={options.flip} onChange={change} />}
      {show && show.problems.length > 0 && (
        <section>
          <h3 id={`${id}problems`} tabIndex={-1}>{count(show.problems.length, 'row needs a look', 'rows need a look')}</h3>
          <p>{show.ops.length ? 'The rest still goes in. ' : ''}Put {show.problems.length === 1 ? 'it' : 'them'} right in your spreadsheet and bring it in again. What is already in the record is left alone.</p>
          <Some of={show.problems} first={5} className={s.rows} what="rows">
            {(p, i) => <li key={i} tabIndex={-1}><span className={s.gutter}><span className="only-read-aloud">Row </span>{p.row}</span><span><span className={s.why}>{unbroken(p.message)}</span>{p.words && <span className={s.said}>{p.words}</span>}</span></li>}
          </Some>
        </section>
      )}
      {show && show.leads.length > 0 && <NewLeads leads={show.leads} hasPanels={show.columns.some((c) => c.as === 'via.device')} />}
      {show && show.devices.length > 0 && <NewDevices reading={show} />}
      {show && show.changes.length > 0 && (
        <section>
          <h3>{count(show.changes.length, 'change')} to what is already there</h3>
          <Some of={show.changes} first={5} className={s.changes} what="changes">
            {(c, i) => <li key={i} tabIndex={-1}><span className={s.device}>{c.name}</span><span>{c.what}</span></li>}
          </Some>
        </section>
      )}
    </div>
  );
}

/** In the order they are in, with the hidden ones last. */
const inTurn = (sheets: SheetState['sheets']) => sheets.map((x, i) => ({ ...x, i })).sort((a, b) => Number(a.hidden) - Number(b.hidden));

function NewDevices({ reading: { devices, rooms, guessed } }: { reading: Reading }) {
  return (
    <section>
      <h3>{count(devices.length, 'new device')}</h3>
      {rooms.length > 0 && <p>{rooms.length === 1 ? 'One room is' : `${count(rooms.length, 'room')} are`} new as well: {listOf(rooms, 8)}.</p>}
      {guessed && <p>Farend guessed what each one is from its name. You can change any of them afterwards.</p>}
      <Some of={devices} first={6} className={s.devices} what="devices">
        {(d) => <li key={d.id} tabIndex={-1}><DeviceIcon kind={d.kind} size={19} /><span><span className={s.device}>{d.name}</span><span className={s.said}>{DEVICE_KINDS[d.kind].one}, {d.where || 'not placed yet'}</span></span></li>}
      </Some>
    </section>
  );
}
