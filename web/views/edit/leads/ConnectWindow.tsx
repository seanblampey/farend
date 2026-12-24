// Connect two things. The window is the cable: choose where each end goes, then say what sort of lead it is.
import { CircleAlert, CircleCheck, Undo2 } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { sureBetween, usualBetween, usualColour } from '../../../../shared/joins.ts';
import { describeEnd, lookup } from '../../../../shared/lookup.ts';
import { makeCable } from '../../../../shared/make.ts';
import type { CableEnd, CableKind, Site } from '../../../../shared/schema.ts';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Check, Dialog, StepsBack, useSteps } from '../../../ui/index.ts';
import { Details } from './Details.tsx';
import { EndChooser } from './EndChooser.tsx';
import { misfit, suits, troubleAt } from './ends.ts';
import { readMeters } from './fields.ts';
import { nextLabel } from './labels.ts';
import { LeadFields } from './LeadFields.tsx';
import { LeadPicture, type Which } from './LeadPicture.tsx';
import { troubleWords } from './trouble.ts';
import { useStillOpen } from './useStillOpen.ts';
import s from './window.module.css';

type Ends = Record<Which, CableEnd | null>;
const NEITHER: Ends = { a: null, b: null };

export function ConnectWindow({ from, to, onClose }: { from?: CableEnd; to?: CableEnd; onClose: () => void }) {
  const store = useSiteStore();
  const stillOpen = useStillOpen();
  const now = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  // A new cable is in the record before the server has answered. The window keeps to the site as it was, or the cable would get in its own way.
  const [held, setHeld] = useState<Site | null>(null);
  const busy = !!held;
  const site = held ?? now;
  const [ends, setEnds] = useState<Ends>({ a: from ?? null, b: to ?? null });
  const { at: active, go: setActive, start: startAt, before } = useSteps<Which | null>(!from ? 'a' : !to ? 'b' : null);
  // Nothing here until someone chooses. Until then they follow what the ends give away, or the lead before this one.
  const [ownKind, setOwnKind] = useState<CableKind | null>(null);
  const [ownColor, setOwnColor] = useState<string | null | undefined>(undefined); // null is a choice as well: leave it open
  const [ownLabel, setOwnLabel] = useState<string | null>('');
  const [length, setLength] = useState('');
  const [again, setAgain] = useState(false);
  /** The lead that went in just before this one, when several go in one after another. `out` once Undo has taken it out again. */
  const [last, setLast] = useState<{ id: string; ends: Ends; kind: CableKind; color: string | null; label: string; length: string; words: string; out: boolean } | null>(null);
  const [undoing, setUndoing] = useState(false);
  /** How many have gone in and stayed in. */
  const [made, setMade] = useState(0);

  const { a, b } = ends;
  const usual = usualBetween(site, a, b);
  const sure = sureBetween(site, a, b);
  // A lead that was left open has nothing to say about the next one, if these two ends do.
  const kept = last && suits(last.kind, usual) && (last.kind !== 'unknown' || sure === 'unknown') ? last : null;
  const kind = ownKind ?? kept?.kind ?? sure;
  const color = ownColor !== undefined ? ownColor : kept ? kept.color : usualColour(kind);
  const suggest = useMemo(() => (a && b ? nextLabel(site, [a, b], kind === 'power') : ''), [site, a, b, kind]);
  const label = ownLabel ?? suggest;
  const meters = readMeters(length);
  const trouble = { a: troubleWords(troubleAt(site, a)), b: troubleWords(troubleAt(site, b)) };
  const wrong = misfit(site, a, b);
  const ready = a && b && !active && !wrong && !trouble.a && !trouble.b && !meters.error;

  const choose = useCallback((e: CableEnd) => {
    if (!active) return;
    const next = { ...ends, [active]: e };
    setEnds(next);
    setActive(!next.a ? 'a' : !next.b ? 'b' : null);
  }, [ends, active, setActive]);

  const finish = (id: string | undefined) => {
    onClose();
    if (!id) return;
    // A port that is already on show now shows its new cable, so there is no need to move away from it.
    const { selected, select } = store.getState();
    const c = lookup(store.getState().site).cable.get(id);
    const onShow = c && selected?.type === 'port' && [c.a, c.b].some((e) => e.type === 'port' && e.deviceId === selected.deviceId && e.portId === selected.portId);
    if (c && !onShow) select({ type: 'cable', id });
  };
  const connect = async () => {
    if (!ready || !a || !b || busy) return;
    const cable = makeCable({ a, b, kind, color, label: label.trim(), meters: meters.value, status: 'confirmed' });
    const words = `${describeEnd(site, a)} now goes to ${describeEnd(site, b)}`;
    setHeld(site);
    // With another to come the message is shown in here, where its Undo can be reached.
    const done = await store.getState().change([{ op: 'cable.add', cable }], again ? undefined : words);
    setHeld(null);
    if (!done || !stillOpen()) return;
    if (!again) { finish(cable.id); return; }
    setLast({ id: cable.id, ends, kind, color, label, length, words, out: false });
    setMade(made + 1);
    setEnds(NEITHER);
    startAt('a');
    setOwnKind(null);
    setOwnColor(undefined);
    setOwnLabel(label.trim() ? null : ''); // someone who is labelling leads as they go gets the next label ready
    setLength('');
  };
  /** Takes the last one out again, and puts it back in the window as it was, so whatever was wrong can be put right. */
  const undo = async () => {
    if (!last || undoing) return;
    setUndoing(true);
    await store.getState().undo();
    setUndoing(false);
    if (lookup(store.getState().site).cable.has(last.id)) return; // it was refused, and the reason has been shown
    setLast({ ...last, out: true });
    setMade(made - 1);
    setEnds(last.ends);
    startAt('a', 'b', null);
    setOwnKind(last.kind);
    setOwnColor(last.color);
    setOwnLabel(last.label);
    setLength(last.length);
  };
  const leave = () => finish(last?.out ? undefined : last?.id);
  /** One end alone is soon chosen again, and ends the window was opened with were not chosen here. */
  const unsaved = (!!a && !!b && !(from && to && !last)) || ownKind !== null || ownColor !== undefined || !!ownLabel?.trim() || !!length.trim();

  return (
    <Dialog title="Connect a cable" onClose={leave} keepOpen unsaved={unsaved} width={880} onSubmit={() => void connect()} foot={(
      <>
        <div className={s.again} data-early={!!active || undefined}><Check checked={again} onChange={(e) => setAgain(e.target.checked)} label="Then connect another like it" /></div>
        <Button look="plain" onClick={leave}>{made ? 'Done' : 'Cancel'}</Button>
        <Button type="submit" look="main" busy={busy} disabled={!ready}>Connect</Button>
      </>
    )}>
      <StepsBack {...before} />
      {last && (last.out
        ? <p className={s.made} data-out role="status"><Undo2 size={17} aria-hidden="true" /><span>Taken out again. Put it right and connect it, or leave it out.</span></p>
        : <p className={s.made} role="status"><CircleCheck size={17} aria-hidden="true" /><span>{last.words}</span><Button size="small" busy={undoing} onClick={() => void undo()}>Undo</Button></p>)}
      <LeadPicture site={site} ends={ends} active={active} color={color} kind={kind} label={label.trim()} meters={meters.value} trouble={trouble} onChange={setActive} onKeep={() => setActive(!a ? 'a' : !b ? 'b' : null)} />
      <div className={s.step}>
        {active
          ? <EndChooser key={`${active} ${last?.id ?? ''}`} site={site} live={live} which={active} other={ends[active === 'a' ? 'b' : 'a']} start={ends[active] ?? last?.ends[active] ?? null} onChoose={choose} />
          : (
            <Details>
              {wrong && <p className={s.wrong} role="alert"><CircleAlert size={17} aria-hidden="true" /><span>{wrong} Change one of the ends.</span></p>}
              <LeadFields kind={kind} onKind={setOwnKind} usual={usual} color={color} onColor={setOwnColor} label={label} onLabel={setOwnLabel} suggest={suggest} length={length} onLength={setLength} lengthError={meters.error} />
            </Details>
          )}
      </div>
    </Dialog>
  );
}
