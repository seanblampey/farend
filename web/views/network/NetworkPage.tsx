// The network: scan it, see what came of it, and put the record right.
import { useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import type { Suggestion } from '../../../shared/live.ts';
import { count } from '../../../shared/words.ts';
import { useLoad, useSession } from '../../app/session.tsx';
import { useCanEdit, useSite, useSiteStore, useSuggestions } from '../../app/site.tsx';
import { useKeys } from '../../app/keys.ts';
import { useReducedMotion } from '../../app/theme.ts';
import { ago, useNow } from '../../app/time.ts';
import { siteLink } from '../../app/where.ts';
import { Button, ButtonLink, Page, PortLight, useTitle } from '../../ui/index.ts';
import { WithPanel } from '../inspect/Inspector.tsx';
import { unracked } from '../rack/fill.ts';
import { AskPanels } from './ask/AskPanels.tsx';
import { Found, useFound } from './find/Found.tsx';
import { foundRows, tallyOf, type Filter } from './find/hosts.ts';
import { FirstLines, Line, Lines, type Go } from './find/Lines.tsx';
import { useSteady } from './find/steady.ts';
import { useStep } from './find/step.ts';
import { newsWords, placeAdvice, tookWords } from './find/story.ts';
import { Tester } from './find/Tester.tsx';
import { addWords, addedWords, amounts, groupWorth, planAll } from './find/worth.ts';
import { WorthLook } from './find/WorthLook.tsx';
import s from './network.module.css';

export function NetworkPage() {
  return <WithPanel section="network"><Network /></WithPanel>;
}

function Network() {
  const canEdit = useCanEdit();
  const { backend } = useSession();
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const isPicked = useSite((x) => x.selected !== null);
  const worth = useSuggestions();
  const still = useReducedMotion();
  const logins = useLoad(() => (canEdit ? backend.credentials() : Promise.resolve([])), [backend, canEdit]);
  const found = useFound();
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  /** The scan an empty record was just filled in from. */
  const [filledFrom, setFilledFrom] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const ask = useRef<HTMLDivElement>(null);
  useTitle(`Network, ${site.name}`);
  useSteady(box);
  useKeys({ escape: () => store.getState().select(null) }, isPicked);

  const rows = useMemo(() => foundRows(site, live), [site, live]);
  const tally = useMemo(() => tallyOf(rows, live), [rows, live]);
  const groups = useMemo(() => groupWorth(worth), [worth]);
  const advice = useMemo(() => placeAdvice(live.lastScan?.advice ?? [], rows.length > 0), [live.lastScan, rows]);
  const isScanned = live.lastScan !== null;
  const inGroup = (id: string): Suggestion[] => groups.find((g) => g.id === id)?.items ?? [];
  const fresh = inGroup('new');
  const chosen = fresh.filter((x) => !skip.has(x.id));
  const isSilent = isScanned && (!tally.answered || advice.scan.some((a) => a.id === 'nobody-answered'));
  // Nothing that answers is written down yet, so filling the record in is what matters most.
  const isFill = canEdit && !isSilent && !tally.anyRecorded && fresh.length > 0;
  const toRack = useMemo(() => (canEdit && site.racks.length ? unracked(site).length : 0), [canEdit, site]);
  // Once the record is filled in, the rack comes next: the one thing a scan can't see.
  const isRackNext = !isFill && toRack > 0 && filledFrom === live.lastScan?.id;
  const step = useStep(isFill ? 'fill' : isRackNext ? 'rack' : null, adding, box);
  const there = { devices: site.devices.length, cables: site.cables.length };

  const goTo = (el: HTMLElement | null, focus: HTMLElement | null | undefined): void => {
    el?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    focus?.focus({ preventScroll: true });
  };
  const goToId = (id: string): void => { const el = document.getElementById(id); goTo(el, el?.querySelector<HTMLElement>('[tabindex="-1"]')); };
  const goToAsk = (): void => goTo(ask.current, ask.current?.querySelector<HTMLElement>('button, a[href], input, summary'));
  const showOnly = (only: Filter): void => { found.set({ q: '', only }); goToId('found'); };
  const go = (to: Go): void => {
    if (to === 'quiet' || to === 'passing') showOnly(to);
    else goToId(`worth-${to === 'faults' ? 'fault' : to === 'checks' ? 'look' : to}`);
  };
  // Without a switch to ask, Farend can't know what is plugged in where. Say what that costs, why, and where to do something about it.
  const trouble = canEdit ? advice.switches.find((a) => a.tone === 'warning') : undefined;
  const why = trouble?.title ?? (advice.switches.some((a) => a.id === 'no-switch') ? 'See why' : 'Ask the switches');
  const askLine = tally.answered > 0 && !live.switches.length
    ? <Line light={trouble ? 'slow' : 'off'}>Farend knows these things are here, but not which port each one is in.{canEdit && <> <button type="button" onClick={goToAsk}>{why}</button></>}</Line>
    : trouble && <Line light="slow" onClick={goToAsk}>{trouble.title}</Line>;
  const yes = (list: Suggestion[], shown: Suggestion[]): void => {
    setAdding(true);
    if (isFill) setFilledFrom(live.lastScan?.id ?? ''); // it only counts once they are in
    // Working out a big change takes a moment, so let the button say so first.
    setTimeout(() => {
      const plan = planAll(site, live, list, shown);
      const said = `${addedWords(plan)}${plan.left ? `. ${plan.left} didn’t fit, so have another look at ${plan.left === 1 ? 'it' : 'them'}` : ''}`;
      void store.getState().change(plan.ops, said).then(() => setAdding(false));
    }, 30);
  };
  const onSkip = (ids: string[], out: boolean): void => setSkip((now) => { const next = new Set(now); for (const id of ids) if (out) next.add(id); else next.delete(id); return next; });

  return (
    <Page title="Network" intro={isScanned && <LastScan />}>
      <div ref={box} className={s.network}>
        <Tester answered={tally.answered} first={tally.first} isSilent={isSilent} advice={advice.scan} logins={logins.data} onAsk={goToAsk}
          news={newsWords(tally.answered, isSilent, fresh.filter((x) => x.kind === 'new-device').length, inGroup('fault').length + inGroup('look').length)}
          lines={isScanned && (isFill
            ? <FirstLines tally={tally} go={go}>{askLine}</FirstLines>
            : (
              <Lines tally={tally} faults={inGroup('fault')} fresh={fresh} checks={inGroup('look')} tidy={inGroup('tidy')} go={go}
                lead={isRackNext && <Line light="good"><b>{amounts(there)} {there.devices + there.cables === 1 ? 'is' : 'are'} in the record now.</b> The network can’t say where things stand, so next, put the gear in its rack.</Line>}>
                {toRack > 0 && !isRackNext && <Line light="off">{count(toRack, 'device isn’t', 'devices aren’t')} in a rack yet. <Link to={siteLink(site.id)}>Put {toRack === 1 ? 'it' : 'them'} in place</Link></Line>}
                {askLine}
              </Lines>
            ))}
          instead={isFill ? (
            <div ref={step.ref} className={s.fill}>
              <Button look="main" size="large" busy={adding} disabled={!chosen.length} onClick={() => yes(chosen, fresh)}>{addWords(chosen.length, fresh.length)}</Button>
              <Button look="plain" onClick={() => go('new')}>Choose which</Button>
            </div>
          ) : isRackNext && <div ref={step.ref} className={s.fill}><ButtonLink look="main" size="large" to={siteLink(site.id)}>Put the gear in its rack</ButtonLink></div>} />
        {isScanned && !(isSilent && !groups.length) && <WorthLook groups={groups} skip={skip} onSkip={onSkip} onYes={yes} busy={adding} addLook={!isFill ? 'solid' : step.inView ? 'hidden' : 'main'} />}
        {rows.length > 0 && <Found list={found} rows={rows} counts={tally.counts} advice={advice.found} />}
        <div ref={ask} className={s.ask}>
          {canEdit && advice.switches.map((a) => (
            <section key={a.id} className={s.notice}><h2>{a.title}</h2><p><PortLight state={a.tone === 'warning' ? 'slow' : 'off'} /><span>{a.text}</span></p></section>
          ))}
          <AskPanels onLogins={() => void logins.reload()} />
        </div>
      </div>
    </Page>
  );
}

/** 'Last scanned 4 minutes ago from sbc-vm1. It took 38 seconds.' */
function LastScan() {
  const last = useSite((x) => x.live.lastScan);
  const now = useNow();
  if (!last) return null;
  const took = tookWords(last.startedAt, last.finishedAt);
  return <>Last scanned {ago(last.finishedAt, now)}{last.vantage.machine && ` from ${last.vantage.machine}`}.{took && <> <span className={s.took}>It took {took}.</span></>}</>;
}
