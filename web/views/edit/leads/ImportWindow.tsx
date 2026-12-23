// Bring in a spreadsheet of cables: choose it, see what it would do, then do it all in one change.
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Site } from '../../../../shared/schema.ts';
import { listOf } from '../../../../shared/words.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, Waiting } from '../../../ui/index.ts';
import { ChooseSheet } from './ChooseSheet.tsx';
import s from './import.module.css';
import { didDo, tally, whyUnusable, willDo } from './reading.ts';
import { openSheet, whyNotPasted } from './sheet-file.ts';
import { SheetPreview } from './SheetPreview.tsx';
import { useIncoming, type Incoming } from './useIncoming.ts';
import { useReading, type Sheet } from './useReading.ts';
import { useStillOpen } from './useStillOpen.ts';
import w from './window.module.css';

/** What was offered, what to do instead, and the headings it had if it got that far. */
type Wrong = { name: string; advice: string; saw?: string[] };
const PASTED = 'Pasted rows';

export function ImportWindow({ onClose }: { onClose: () => void }) {
  const store = useSiteStore();
  const stillOpen = useStillOpen();
  const now = useSite((x) => x.site);
  // What goes in is in the record before the server has answered. Until then the window keeps to the site as it was, or it would say there is nothing new.
  const [held, setHeld] = useState<Site | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [refused, setRefused] = useState<Wrong | null>(null);
  /** What went in just before, when a sheet needs more than one go. */
  const [last, setLast] = useState('');
  const [undoing, setUndoing] = useState(false);
  const turn = useRef(0);
  const { reading, busy, broke } = useReading(held ?? now, sheet);

  const unusable = reading && whyUnusable(reading);
  const wrong: Wrong | null = refused
    ?? (sheet && broke ? { name: sheet.name, advice: 'Farend couldn’t make sense of that. Save the spreadsheet as a CSV file again, or copy its cells and paste them here.' } : null)
    ?? (sheet && unusable ? { name: sheet.name, advice: unusable, saw: reading.headings.map((h) => h.heading) } : null);
  const ready = sheet && reading && !unusable && !undoing ? { sheet, reading } : null;
  const todo = ready ? willDo(tally(ready.reading.ops)) : '';

  const open = (x: Sheet | null) => { turn.current++; setRefused(null); setLast(''); setSheet(x); };
  const refuse = (x: Wrong) => { turn.current++; setRefused(x); };
  const take = async ({ files, text, how, folder }: Incoming) => {
    if (held) return;
    const [file] = files;
    if (folder) { refuse({ name: file?.name ?? '', advice: 'That is a folder. Open it and use the spreadsheet inside.' }); return; }
    if (files.length > 1) { refuse({ name: `${files.length} files`, advice: 'Bring them in one at a time, so you can see what each one does.' }); return; }
    if (file && how === 'pasted' && file.type.startsWith('image/')) { refuse({ name: 'A picture', advice: 'That is a picture of the cells, and Farend needs the cells themselves. Select them in your spreadsheet, copy them and paste again.' }); return; }
    if (!file) { const advice = whyNotPasted(text); if (advice) refuse({ name: '', advice }); else open({ name: PASTED, text }); return; }
    const mine = ++turn.current;
    const got = await openSheet(file);
    if (mine !== turn.current) return; // something else was chosen in the meantime
    if ('advice' in got) refuse({ name: file.name, advice: got.advice }); else open({ name: file.name, text: got.text });
  };
  const over = useIncoming((x) => void take(x));

  // Each step, and any advice about what was chosen, starts at the top however far down the last one was.
  const box = useRef<HTMLDivElement>(null);
  const isReady = !!ready;
  useLayoutEffect(() => { box.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [isReady, refused, unusable, last]);

  const bringIn = async () => {
    if (!ready || !todo || busy || held) return;
    const { ops, stopsAt } = ready.reading;
    const said = didDo(tally(ops));
    setHeld(now);
    // With more to come the message is shown in here, where its Undo can be reached.
    const done = await store.getState().change(ops, stopsAt === null ? said : undefined);
    setHeld(null);
    if (!done || !stillOpen()) return;
    if (stopsAt === null) { onClose(); return; }
    setLast(said);
    setSheet({ ...ready.sheet }); // the same words again, against a record that now has the first part in it
  };
  const undo = async () => {
    setLast('');
    setUndoing(true);
    await store.getState().undo();
    setUndoing(false);
    setSheet((x) => x && { ...x }); // back to the whole sheet, so nothing about the rest of it stays on show
  };

  return (
    <Dialog title="Bring in a spreadsheet" onClose={onClose} keepOpen width={860} foot={ready && (
      <>
        {todo && <p className={w.aside}>One Undo puts it all back.</p>}
        <Button look={todo ? 'plain' : 'solid'} onClick={onClose}>{!todo ? 'Close' : last ? 'Done' : 'Cancel'}</Button>
        {todo && <Button look="main" className={s.go} busy={!!held} disabled={busy} onClick={() => void bringIn()}>{todo}</Button>}
      </>
    )}>
      <div ref={box} className={`${w.step} ${s.window}`}>
        {last && <p className={w.made} role="status"><CircleCheck size={17} aria-hidden="true" /><span>{last}. {ready && todo && 'Here is the rest.'}</span><Button size="small" onClick={() => void undo()}>Undo</Button></p>}
        {wrong && (
          <div className={s.wrong} role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <div>{wrong.name && <p className={s.wrongName}>{wrong.name}</p>}<p>{wrong.advice}</p>{!!wrong.saw?.length && <p>The row it took for headings says {listOf(wrong.saw, 6)}.</p>}</div>
          </div>
        )}
        {ready ? <SheetPreview key={last} name={ready.sheet.name} reading={ready.reading} onOther={() => open(null)} />
          : last && !wrong ? <Waiting>{`Reading the rest of ${sheet?.name}`}</Waiting>
            : <ChooseSheet site={now} reading={sheet && !wrong ? sheet.name : ''} over={over} onFiles={(files) => void take({ files, text: '', how: 'dropped', folder: false })} onText={(text) => void take({ files: [], text, how: 'pasted', folder: false })} onStop={() => open(null)} />}
      </div>
    </Dialog>
  );
}
