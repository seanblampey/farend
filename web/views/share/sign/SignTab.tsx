// The sign on the rack door: turning its code on, saying who will see what, and printing it.
import { QrCode } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { count, listOf } from '../../../../shared/words.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, ButtonLink, Confirm, Copy, Field, Select, State, say } from '../../../ui/index.ts';
import { Bench, Fold, Group, Note, PrintButton } from '../Bench.tsx';
import { PAPER, usualPaper } from '../print/paper.ts';
import { Papers, usePrinter, type Job } from '../print/Print.tsx';
import s from './sign.module.css';
import { homeOf, isNumber, reachOf, signUrl } from './address.ts';
import { pairUp, sizeOf, type Sign, type SignPaper } from './layout.ts';
import { SignSheet } from './Signs.tsx';
import { WhoSees } from './WhoSees.tsx';

type Want = { on: boolean; details: boolean; fresh: boolean };

export function SignTab({ first }: { /** The rack to start with, when the address says so. */ first: string | null }) {
  const { backend, app, can } = useSession();
  const site = useSite((x) => x.site);
  const share = useSite((x) => x.share);
  const store = useSiteStore();
  const racks = useMemo(() => [...site.racks].sort((a, b) => a.order - b.order), [site]);
  const [picked, setPicked] = useState(first ?? 'racks');
  // The rack may have been taken out of the record since, and one rack needs no choice between it and all of them.
  const which = racks.some((r) => r.id === picked) ? picked : picked === 'racks' && racks.length > 1 ? 'racks' : picked === 'site' ? 'site' : racks[0]?.id ?? 'site';
  const [paper, setPaper] = useState<SignPaper>(() => usualPaper(navigator.languages));
  const [details, setDetails] = useState(share.details);
  /** Sent to the server and not answered yet. The page shows it straight away. */
  const [sent, setSent] = useState<Partial<Want> | null>(null);
  const line = useRef(Promise.resolve());
  const [asking, setAsking] = useState(false);
  /** Turning it on again brings back the same code, and the signs already printed with it. */
  const before = share.made;
  const showsDetails = share.on ? sent?.details ?? share.details : details;
  const busy = sent !== null;
  const sample = backend.mode === 'sample';
  const mayChange = can('editor');

  // Somebody at the rack may have opened it since this page did.
  useEffect(() => { if (store.getState().share.on && !sample) void store.getState().reload().catch(() => {}); }, [store, sample]);

  // Turning the code on or off takes away the button that did it. The keyboard carries on from the main button that is there now.
  const bar = useRef<HTMLDivElement>(null);
  const flipped = useRef(false);
  useEffect(() => {
    if (flipped.current && document.activeElement === document.body) bar.current?.querySelector('button')?.focus({ preventScroll: true });
    flipped.current = false;
  }, [share.on]);

  // One at a time and in order, so changing your mind on slow Wi-Fi ends on the last thing you chose.
  const set = (want: Partial<Want>, said: string, undo?: Partial<Want>): Promise<void> => {
    setSent(want);
    flipped.current = want.on !== undefined && want.on !== share.on;
    line.current = line.current.then(async () => {
      try {
        const { on, details } = store.getState().share;
        const now = await backend.setShare(site.id, { on, details, fresh: false, ...want });
        store.getState().setShare(now);
        // A code that goes nowhere isn't ready for anything, and the page is about to say so in red.
        const nowhere = want.on && !sample && reachOf(now.url) === 'nowhere';
        say(nowhere ? `${want.fresh ? 'New code made' : 'The code is on'}, but only this computer can open it` : said, { about: 'code', action: undo && { label: 'Undo', run: () => void set(undo, 'The code works again') } });
      } catch (e) { say(asBackendError(e).message, { tone: 'bad', about: 'code' }); }
      setSent((now) => (now === want ? null : now));
    });
    return line.current;
  };
  const pickDetails = (d: boolean): void => {
    setDetails(d);
    if (share.on) void set({ details: d }, d ? 'The code shows addresses and photos too' : 'Addresses and photos are private again');
  };

  const signs = useMemo<Sign[]>(() => {
    const chosen = which === 'racks' ? racks : racks.filter((r) => r.id === which);
    return chosen.length ? chosen.map((r) => ({ key: r.id, site: site.name, rack: r.name, url: share.on ? signUrl(share.url, r.id) : '' })) : [{ key: 'site', site: site.name, rack: null, url: share.on ? share.url : '' }];
  }, [which, racks, site.name, share]);
  const sheets = useMemo(() => pairUp(signs, paper), [signs, paper]);
  const job = useMemo<Job>(() => ({ name: `Door ${signs.length === 1 ? 'sign' : 'signs'}, ${signs.length === 1 ? signs[0].rack ?? site.name : site.name}`, size: sizeOf(paper), sheets: sheets.map((x) => () => <SignSheet signs={x} paper={paper} />) }), [sheets, signs, paper, site.name]);
  const { print, printout } = usePrinter(share.on ? job : null);
  const reach = share.on && !sample ? reachOf(share.url) : 'anywhere';
  const twice = paper !== 'a5' && signs.length === 1;
  const printed = twice ? 2 : signs.length;

  return (
    <Bench
      bar={bar}
      sum={share.on ? `${count(printed, 'sign')} on ${count(sheets.length, 'sheet')} of ${paper === 'a5' ? 'A5' : PAPER[paper].name}` : 'A sign for the rack door'}
      hint={!share.on ? (before
        ? `The code is off. ${mayChange ? 'Turn it on, and the signs you have already printed work again.' : 'Someone who can edit this site can turn it on.'}`
        : mayChange ? 'It needs a code before you can print it.' : 'It has no code yet. Someone who can edit this site has to make one.')
        : paper === 'a5' ? 'Put A5 paper in the printer first.' : twice ? 'One for the front and one for the back. Cut along the line.' : 'Cut each sheet along the line.'}
      action={share.on
        ? <PrintButton words={reach === 'nowhere' ? 'Print anyway' : `Print ${count(sheets.length, 'sheet')}`} main={reach !== 'nowhere'} run={() => print()} />
        : mayChange && <Button look="main" busy={busy} icon={<QrCode size={17} aria-hidden="true" />} onClick={() => void set({ on: true, details }, before ? 'The code works again' : 'The code is ready to print')}>{before ? 'Turn the code on' : 'Make a code'}</Button>}
      options={(
        <>
          {share.on && (
            <Group title="The code">
              <div className={s.code}>
                <State tone="good">{share.views ? `On, opened ${share.views === 1 ? 'once' : count(share.views, 'time')}` : 'On, not opened yet'}</State>
                <Copy text={share.url} what="address" />
                {!sample && <ButtonLink size="small" href={share.url} target="_blank" rel="noreferrer">See what they see</ButtonLink>}
              </div>
            </Group>
          )}
          {racks.length > 0 && (
            <Field label="Which sign" hint={which === 'site' ? 'It opens on the first rack.' : which === 'racks' ? 'Each one opens on its own rack.' : 'It opens on this rack.'}>
              <Select value={which} onChange={(e) => setPicked(e.target.value)}>
                {racks.length > 1 && <option value="racks">One for each rack ({racks.length})</option>}
                {racks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                <option value="site">One for the whole site</option>
              </Select>
            </Field>
          )}
          <Field label="Paper">
            <Select value={paper} onChange={(e) => setPaper(e.target.value as SignPaper)}>
              <option value="a4">A4, two to a sheet</option><option value="letter">Letter, two to a sheet</option><option value="a5">A5, one to a sheet</option>
            </Select>
          </Field>
          <WhoSees details={showsDetails} onChange={mayChange ? pickDetails : undefined} />
          {before && mayChange && (
            <Fold title="Stop old signs working">
              <div className={s.stop}><p>If a code gets around too far, make a new one. Every sign you have already printed stops working{share.on ? '' : ' for good'}.</p><Button size="small" onClick={() => setAsking(true)}>Make a new code</Button></div>
              {share.on && <div className={s.stop}><p>Or turn it off for now. Turn it back on later and the same signs work again.</p><Button size="small" busy={busy} onClick={() => void set({ on: false }, 'The code is off. Signs already printed open nothing.', { on: true })}>Turn the code off</Button></div>}
            </Fold>
          )}
        </>
      )}>
      {share.on && <Warning reach={reach} url={share.url} sample={sample} admin={can('admin')} named={!!app?.settings.publicUrl} />}
      <Papers job={job} tallest={paper === 'a5' ? 590 : 660} piece="sheet" label={(i) => `Sheet ${i + 1} of ${sheets.length}: ${share.on ? '' : 'an example without a code, '}${listOf([...new Set(sheets[i].flatMap((x) => (x ? [x.rack ?? x.site] : [])))])}`} />
      {printout}
      {asking && (
        <Confirm title="Make a new code?" action="Make a new code" onClose={() => setAsking(false)} onYes={() => set({ on: true, details: showsDetails, fresh: true }, 'New code made. Print the signs again and swap them.')}>
          Every sign already printed for {site.name} stops working {share.on ? 'straight away' : 'for good'}, and there is no way to bring the old code back. You will need to print new signs and swap them.
        </Confirm>
      )}
    </Bench>
  );
}

/** Said before anyone prints a sign that won't open on a phone. */
function Warning({ reach, url, sample, admin, named }: { reach: ReturnType<typeof reachOf>; url: string; sample: boolean; admin: boolean; /** Somebody has set the address by hand. */ named: boolean }) {
  if (sample) return <Note><p>This is the sample, so its code has a made-up address and opens nothing. On your own Farend it opens this site on the phone.</p></Note>;
  const home = homeOf(url);
  if (reach === 'nowhere') {
    return (
      <Note tone="bad">
        <p><strong>These signs would go nowhere.</strong> The code opens {home}, and that only works on the computer Farend runs on. {admin ? 'Set the address other people use first.' : 'Ask an admin to set the address other people use, in Settings.'}</p>
        {admin && <div><ButtonLink look="main" to="/settings?see=address">Set the address</ButtonLink></div>}
      </Note>
    );
  }
  if (reach === 'nearby') {
    return (
      <Note tone={isNumber(url) && !named ? 'look' : 'plain'}>
        <p>{isNumber(url) && !named
          ? <><strong>The code uses this computer’s address, {home}.</strong> If the router ever gives it a different one, these signs stop working. Keep the address the same on the router{admin ? ', or give Farend a name in Settings' : ''}.</>
          : <>The code opens {home}.</>} A phone has to be on this network to open it.</p>
        {isNumber(url) && !named && admin && <div><ButtonLink size="small" to="/settings?see=address">Open Settings</ButtonLink></div>}
      </Note>
    );
  }
  return null;
}
