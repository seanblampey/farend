// Labels for the cables: which ones, what they say, and the sheet or tape they go on.
import { useMemo, useState } from 'react';
import { lookup } from '../../../../shared/lookup.ts';
import { nowIso } from '../../../../shared/make.ts';
import type { Site } from '../../../../shared/schema.ts';
import { count, paintOf } from '../../../../shared/words.ts';
import { useSession } from '../../../app/session.tsx';
import { useCanEdit, useSite } from '../../../app/site.tsx';
import { ago, useNow } from '../../../app/time.ts';
import { siteLink } from '../../../app/where.ts';
import { Button, ButtonLink, Check, Dialog, Empty, Field, Select, Tape, say, startHere } from '../../../ui/index.ts';
import { Bench, Choices, Fold, Note, PrintButton } from '../Bench.tsx';
import { NumberInput } from '../NumberInput.tsx';
import { PAPER, usualPaper } from '../print/paper.ts';
import { Papers, usePrinter, type Job } from '../print/Print.tsx';
import { LabelHabits, NOTHING_PRINTED, PrintedLabels, keep, recall, storeFor } from '../remember.ts';
import s from '../share.module.css';
import { Backing } from './Backing.tsx';
import { designLabels, tapeLength } from './design.ts';
import { LabelSheet, TapePiece } from './LabelSheet.tsx';
import { LookPicture } from './LookPicture.tsx';
import { dealOut, keepOnSheet, nextStart, perSheet } from './sheets.ts';
import { StockFields } from './StockFields.tsx';
import { SMALLEST, STOCK, gridProblem, usualStock } from './stock.ts';
import { labelsFor, marksOf, pickCables, type Which } from './text.ts';

const usual = (): LabelHabits => {
  const paper = usualPaper(navigator.languages);
  const stock = usualStock(paper);
  return { wording: 'own', look: 'flag', whatFor: true, stock, own: { ...STOCK.find((x) => x.id === stock)!.grid }, tape: 12, pieceLength: null, startAt: 1, nudge: { x: 0, y: 0 } };
};
const LONGEST_PIECE = 150;
/** What goes on record if the labels came out. */
type Printed = { cables: number; marks: PrintedLabels['marks']; /** Where the next sheet starts. */ startAt: number };

const whichText = (w: Which): string => ('id' in w ? `${w.type}.${w.id}` : w.type);
const textWhich = (t: string): Which => { const [type, id] = t.split('.'); return (type === 'rack' || type === 'device') && id ? { type, id } : { type: type === 'new' ? 'new' : 'all' }; };

/** Gear with enough cables that someone might label just that. */
function busyGear(site: Site) {
  const l = lookup(site);
  return site.devices.map((d) => ({ d, n: l.cablesOf.get(d.id)?.length ?? 0 })).filter(({ d, n }) => n > 0 && (n > 2 || ['switch', 'patch-panel', 'router', 'firewall'].includes(d.kind)));
}

export function LabelsTab({ first }: { /** Where to start when the address says so. */ first: Which | null }) {
  const site = useSite((x) => x.site);
  const { backend } = useSession();
  const canEdit = useCanEdit();
  const now = useNow();
  const store = storeFor(backend.mode === 'sample');
  const [habits, setHabits] = useState(() => recall(store, 'farend-labels', LabelHabits, usual()));
  const [printed, setPrinted] = useState(() => recall(store, `farend-printed-${site.id}`, PrintedLabels, NOTHING_PRINTED));
  const fresh = useMemo(() => pickCables(site, { type: 'new' }, printed.marks).length, [site, printed]);
  // Somebody who has printed before is most likely back for the ones they have added since.
  const [which, setWhich] = useState<Which>(() => first ?? { type: printed.at && fresh ? 'new' : 'all' });
  const change = (p: Partial<LabelHabits>) => setHabits((h) => { const next = { ...h, ...p }; keep(store, 'farend-labels', next); return next; });
  const l = lookup(site);

  const stock = habits.stock === 'own' ? habits.own : STOCK.find((x) => x.id === habits.stock)?.grid ?? null;
  const grid = habits.stock === 'tape' ? null : stock ?? STOCK[0].grid;
  const problem = grid && habits.stock === 'own' ? gridProblem(grid) : null;
  const startAt = grid ? keepOnSheet(grid, habits.startAt) : 1;
  const cables = useMemo(() => pickCables(site, which, printed.marks), [site, which, printed]);
  const texts = useMemo(() => labelsFor(site, cables, habits.wording, habits.whatFor), [site, cables, habits.wording, habits.whatFor]);
  const piece = useMemo(() => habits.pieceLength ?? Math.min(LONGEST_PIECE, Math.max(20, ...texts.map((t) => tapeLength(t, habits.tape, habits.look)))), [texts, habits.tape, habits.look, habits.pieceLength]);
  const labels = useMemo(() => {
    const size = grid && !problem ? grid : { width: piece, height: habits.tape };
    return designLabels(texts, size, habits.look).map((design, i) => ({ key: texts[i].key, design }));
  }, [texts, grid, problem, piece, habits.tape, habits.look]);
  const hard = labels.filter((x) => !x.design.readable).length;

  // A print window closes in the same way whether somebody printed or changed their mind, so they are asked.
  const [asking, setAsking] = useState<Printed | null>(null);
  const closed = () => {
    const marks = marksOf(site);
    setAsking({ cables: cables.length, marks: Object.fromEntries(cables.map((c) => [c.id, marks.get(c.id) ?? ''])), startAt: grid ? nextStart(labels.length, grid, startAt) : 1 });
  };
  const remember = (did: Printed) => {
    const before = { printed, startAt: habits.startAt };
    const save = (p: PrintedLabels) => { setPrinted(p); keep(store, `farend-printed-${site.id}`, p); };
    setAsking(null);
    save({ at: nowIso(), marks: { ...printed.marks, ...did.marks } });
    change({ startAt: did.startAt });
    say(`${count(did.cables, 'cable')} marked as labelled.${did.startAt > 1 ? ` The next sheet starts at label ${did.startAt}.` : ''}`, { about: 'labels', action: { label: 'Undo', run: () => { save(before.printed); change({ startAt: before.startAt }); } } });
  };

  const name = `Cable labels, ${site.name}`;
  const paper = grid && PAPER[grid.paper];
  const job = useMemo<Job | null>(() => {
    if (!labels.length || problem) return null;
    if (!grid || !paper) return { name, size: { width: piece, height: habits.tape }, sheets: labels.map((x) => () => <TapePiece size={{ width: piece, height: habits.tape }} design={x.design} />) };
    return { name, size: { width: paper.width, height: paper.height }, sheets: dealOut(labels, grid, startAt).map((sheet) => () => <LabelSheet grid={grid} paper={paper} labels={sheet} nudge={habits.nudge} />) };
  }, [labels, problem, grid, paper, piece, habits.tape, habits.nudge, startAt, name]);
  const { print, printout } = usePrinter(job, closed);
  const test = () => {
    if (!grid || !paper || !job) return;
    print({ name: `Test page, ${name}`, size: job.size, sheets: [() => <LabelSheet grid={grid} paper={paper} labels={dealOut(labels, grid, startAt)[0]} nudge={habits.nudge} edges />] });
  };

  if (!site.cables.length) {
    return (
      <Empty title="No cables to label yet" actions={canEdit && <ButtonLink look="main" to={siteLink(site.id, 'cables')}>Go to the cables</ButtonLink>}>
        Labels come from the cables in the record. {canEdit ? 'Add some, and they will be ready to print here' : 'Once somebody adds some, they can be printed here'}, two for each cable.
      </Empty>
    );
  }
  const sheets = job?.sheets.length ?? 0;
  const flag = habits.look === 'flag' ? 'A flag needs bare space to fold round the cable. ' : '';
  const cure = grid ? `${flag}Choose a wider label${flag && ', or make them flat'}.` : habits.pieceLength ? `${flag}Let each one be as long as needed.` : 'Choose a wider tape.';
  // Something to show in the choices, even when there is nothing left to print. A cable with a label of its own shows best how the two differ.
  const shown = cables.length ? cables : site.cables;
  const named = shown.find((c) => c.label.trim());
  const one = [named ?? shown[0]];
  const jacket = paintOf(one[0].color);
  const example = labelsFor(site, one, habits.wording, false)[0];
  const purpose = texts.map((t) => t.small.at(-1)).find((x) => x?.startsWith('for '));
  const racks = [...site.racks].sort((a, b) => a.order - b.order);
  return (
    <Bench
      sum={job ? grid && paper ? `${count(labels.length, 'label')} on ${count(sheets, 'sheet')} of ${paper.name}` : `${count(labels.length, 'label')} on ${habits.tape} mm tape, ${piece} mm each` : problem ? 'Check the measurements' : 'Nothing to print'}
      hint={!job ? problem : (grid ? 'In the print window, leave the scale at 100% so the words land on the labels.' : 'In the print window, choose your label maker and leave the scale at 100%.')}
      action={job && <PrintButton words={`Print ${count(sheets, grid ? 'sheet' : 'label')}`} run={() => print()} />}
      options={(
        <>
          <Field label="Which cables" hint={which.type === 'new' && (printed.at ? `Since you last printed here, ${ago(printed.at, now)}. This browser keeps track.` : 'No labels have been printed from this browser yet, so they all count as new.')}>
            <Select value={whichText(which)} onChange={(e) => setWhich(textWhich(e.target.value))}>
              <option value="all">Every cable ({site.cables.length})</option>
              <option value="new">Only new or changed ones ({fresh})</option>
              {racks.length > 0 && <optgroup label="In one rack">{racks.map((r) => <option key={r.id} value={`rack.${r.id}`}>{r.name} ({pickCables(site, { type: 'rack', id: r.id }).length})</option>)}</optgroup>}
              <optgroup label="On one device">{busyGear(site).map(({ d, n }) => <option key={d.id} value={`device.${d.id}`}>{d.name} ({n})</option>)}</optgroup>
            </Select>
          </Field>
          <Choices title="What they say" value={habits.wording} onChange={(wording) => change({ wording })} options={[
            { value: 'own', name: 'The cable’s own label', about: named ? <Example text={labelsFor(site, one, 'own', false)[0]} /> : `${shown.length === 1 ? 'This cable has' : 'These cables have'} none yet, so this would say where each end plugs in` },
            { value: 'ends', name: 'Where each end plugs in', about: <Example text={labelsFor(site, one, 'ends', false)[0]} /> },
          ]} />
          <Check label="Say what each lead is for" hint={purpose ? `Adds “${purpose}” to leads that go to a panel.` : 'Adds the device behind the panel to leads that go to one.'} checked={habits.whatFor} onChange={(e) => change({ whatFor: e.target.checked })} />
          <Choices title="How they go on" side value={habits.look} onChange={(look) => change({ look })} options={[
            { value: 'flag', name: 'Flag', about: 'Folds round the cable and sticks to itself', picture: <LookPicture look="flag" along={labels[0]?.design.sides[0]?.turned} words={example?.big ?? ''} color={jacket} /> },
            { value: 'flat', name: 'Flat', about: 'Sticks along a thick cable, or beside a port', picture: <LookPicture look="flat" words={example?.big ?? ''} color={jacket} /> },
          ]} />
          <StockFields habits={habits} onChange={change} />
          {grid && !problem && (
            <Field label="Start at label" hint="For a sheet that is partly used. You can click a label on the sheet instead."><NumberInput value={startAt} min={1} max={perSheet(grid)} onChange={(n) => change({ startAt: n })} /></Field>
          )}
          {grid && !problem && <LiningUp nudge={habits.nudge} onNudge={(nudge) => change({ nudge })} onTest={test} />}
        </>
      )}>
      {hard > 0 && <Note tone="look"><p><strong>{hard === labels.length ? 'These would be' : `${count(hard, 'label')} would be`} too small to read.</strong> {cure}</p></Note>}
      {job ? (
        <Papers job={job} most={grid ? 2 : 30} piece={grid ? 'sheet' : 'label'} label={(i) => (grid ? `Sheet ${i + 1} of ${sheets}` : `Label ${i + 1} of ${sheets}`)}
          over={grid && paper ? (i) => <Backing grid={grid} paper={paper} startAt={i === 0 ? startAt : 1} onStart={i === 0 ? (n) => change({ startAt: n }) : undefined} /> : undefined} />
      ) : problem ? grid && paper && Math.min(grid.width, grid.height) >= SMALLEST && (
        <Papers job={{ name, size: paper, sheets: [() => null] }} label={() => 'The sheet as you measured it'} over={() => <Backing grid={grid} paper={paper} startAt={1} />} />
      ) : (
        <Empty title="Every label is up to date" actions={<Button onClick={() => setWhich({ type: 'all' })}>Show every cable</Button>}>Nothing has changed since you printed them {ago(printed.at, now)}.</Empty>
      )}
      {printout}
      {asking && (
        <Dialog title="Did the labels come out right?" onClose={() => setAsking(null)}
          foot={<><Button look="plain" onClick={() => setAsking(null)}>No</Button><Button ref={startHere} look="main" onClick={() => remember(asking)}>Yes, they did</Button></>}>
          <p>If so, {count(asking.cables, 'cable')} will be marked as labelled, and next time you can print only what is new or changed.{asking.startAt > 1 && ` The next sheet will start at label ${asking.startAt}.`}</p>
        </Dialog>
      )}
    </Bench>
  );
}

const Example = ({ text }: { text?: { big: string; small: string[] } }) => (text ? <span className={s.example}><Tape>{text.big}</Tape>{text.small[0]}</span> : null);

function LiningUp({ nudge, onNudge, onTest }: { nudge: { x: number; y: number }; onNudge: (n: { x: number; y: number }) => void; onTest: () => void }) {
  return (
    <Fold title="If they don’t line up">
      <p className={s.hint}>Print the test page on plain paper and hold it against a sheet of labels in front of a light. If everything sits a little off, move it here.</p>
      <Button size="small" onClick={onTest}>Print a test page</Button>
      <div className={s.pair}>
        <Field label="Move right (mm)"><NumberInput value={nudge.x} min={-20} max={20} step={0.5} onChange={(x) => onNudge({ ...nudge, x })} /></Field>
        <Field label="Move down (mm)"><NumberInput value={nudge.y} min={-20} max={20} step={0.5} onChange={(y) => onNudge({ ...nudge, y })} /></Field>
      </div>
    </Fold>
  );
}
