// Bring in a spreadsheet of cables or devices: choose it, see what it would do, then do it all in one change.
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { About } from '../../../../../shared/csv.ts';
import type { Site } from '../../../../../shared/schema.ts';
import { useSite, useSiteStore } from '../../../../app/site.tsx';
import { Button, Dialog, StepsBack, Waiting } from '../../../../ui/index.ts';
import { useStillOpen } from '../useStillOpen.ts';
import w from '../window.module.css';
import { ChooseSheet } from './ChooseSheet.tsx';
import s from './import.module.css';
import { Preview } from './Preview.tsx';
import { didDo, willDo } from './reading.ts';
import { ADVICE, whyNotPasted } from './sheet-file.ts';
import { useIncoming, type Incoming } from './useIncoming.ts';
import { useSheet, type Source } from './useSheet.ts';

/** What was offered, and what to do instead. */
type Wrong = { name: string; advice: string };
const PASTED = 'Pasted rows';

export function ImportWindow({ about = 'cables', onClose }: { /** What there is probably one of on each row. */ about?: About; onClose: () => void }) {
  const store = useSiteStore();
  const stillOpen = useStillOpen();
  const now = useSite((x) => x.site);
  // What goes in is in the record before the server has answered. Until then the window keeps to the site as it was, or it would say there is nothing new.
  const [held, setHeld] = useState<Site | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [refused, setRefused] = useState<Wrong | null>(null);
  /** What went in just before, when a sheet needs more than one go. */
  const [last, setLast] = useState('');
  const [undoing, setUndoing] = useState(false);
  const state = useSheet(held ?? now, source);
  const { reading, why, busy, sheets } = state;
  const isSlow = useLasting(busy, 400);

  // With several sheets to choose from, one that is no use is only a reason to pick another.
  const useless = sheets.length > 1 ? null : why ?? (reading?.stuck === 'empty' ? 'empty' : null);
  const wrong = refused ?? (source && useless ? { name: source.name, advice: ADVICE[useless] } : null);
  const ready = source && !wrong && !undoing && (reading || why) ? source : null;
  const todo = ready && reading ? willDo(reading) : '';

  const open = (x: Source | null) => { setRefused(null); setLast(''); setSource(x); };
  const refuse = (name: string, advice: string) => { setSource(null); setRefused({ name, advice }); };
  const take = ({ files, text, how, folder }: Incoming) => {
    if (held) return;
    const [file] = files;
    if (folder) refuse(file?.name ?? '', 'That is a folder. Open it and use the spreadsheet inside.');
    else if (files.length > 1) refuse(`${files.length} files`, 'Bring them in one at a time, so you can see what each one does.');
    else if (file && how === 'pasted' && file.type.startsWith('image/')) refuse('A picture', 'That is a picture of the cells, and Farend needs the cells themselves. Select them in your spreadsheet, copy them and paste again.');
    else if (file) open({ name: file.name, given: { file } });
    else { const advice = whyNotPasted(text); if (advice) refuse('', advice); else open({ name: PASTED, given: { text } }); }
  };
  const over = useIncoming(take);

  // Each step, and any advice about what was chosen, starts at the top however far down the last one was.
  const box = useRef<HTMLDivElement>(null);
  const isReady = !!ready;
  useLayoutEffect(() => { box.current?.scrollIntoView({ block: 'start', behavior: 'instant' }); }, [isReady, refused, useless, last]);

  const bringIn = async () => {
    if (!reading || !todo || busy || held) return;
    const said = didDo(reading);
    const isLast = reading.stopsAt === null;
    setHeld(now);
    // With more to come the message is shown in here, where its Undo can be reached.
    const done = await store.getState().change(reading.ops, isLast ? said : undefined);
    setHeld(null);
    if (!done || !stillOpen()) return;
    if (isLast) { onClose(); return; }
    setLast(said);
    state.again(); // the same sheet, against a record that now has the first part in it
  };
  const undo = async () => {
    setLast('');
    setUndoing(true);
    await store.getState().undo();
    setUndoing(false);
    state.again(); // back to the whole sheet, so nothing about the rest of it stays on show
  };

  return (
    <Dialog title="Bring in a spreadsheet" onClose={onClose} keepOpen unsaved={todo && `${last ? 'The rest of what is' : 'Nothing'} in ${ready?.name === PASTED ? 'the rows you pasted' : ready?.name} has ${last ? 'not ' : ''}been brought in yet.`} width={860} foot={ready && (
      <>
        {todo && <p className={w.aside}>{isSlow ? 'Reading it again' : 'One Undo puts it all back.'}</p>}
        <Button look={todo ? 'plain' : 'solid'} onClick={onClose}>{!todo ? 'Close' : last ? 'Done' : 'Cancel'}</Button>
        {todo && <Button look="main" className={s.go} busy={!!held} disabled={busy} onClick={() => void bringIn()}>{todo}</Button>}
      </>
    )}>
      <StepsBack count={ready ? 1 : 0} onBack={() => open(null)} />
      <div ref={box} className={`${w.step} ${s.window}`}>
        {last && <p className={w.made} role="status"><CircleCheck size={17} aria-hidden="true" /><span>{last}. {ready && todo && 'Here is the rest.'}</span><Button size="small" onClick={() => void undo()}>Undo</Button></p>}
        {wrong && (
          <div className={s.wrong} role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <div>{wrong.name && <p className={s.wrongName}>{wrong.name}</p>}<p>{wrong.advice}</p></div>
          </div>
        )}
        {ready ? <fieldset disabled={!!held} aria-busy={busy}><Preview key={last} name={ready.name} state={state} onOther={() => open(null)} /></fieldset>
          : last && !wrong ? <Waiting>{`Reading the rest of ${source?.name}`}</Waiting>
            : <ChooseSheet site={now} about={about} reading={source && !wrong ? source.name : ''} over={over} onFiles={(files) => take({ files, text: '', how: 'dropped', folder: false })} onText={(text) => take({ files: [], text, how: 'pasted', folder: false })} onStop={() => open(null)} />}
      </div>
    </Dialog>
  );
}

/** True once something has been going on for a while, so that a quick one doesn't flicker. */
function useLasting(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setLate(true), ms);
    return () => { clearTimeout(t); setLate(false); };
  }, [on, ms]);
  return on && late;
}
