// The scan as a cable tester: eight wires, a big number, and the one button that sets it going.
import { Square } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Advice, Credential, ScanRequest } from '../../../../shared/schema.ts';
import { useCanEdit, useSite } from '../../../app/site.tsx';
import { useReducedMotion } from '../../../app/theme.ts';
import { ago, useNow } from '../../../app/time.ts';
import { forLetters } from '../../../app/wide.ts';
import { WireMap } from '../../../draw/WireMap.tsx';
import { Button, say } from '../../../ui/index.ts';
import { AdviceNote } from './AdviceNote.tsx';
import { placeWords } from './choices.ts';
import { ScanForm, useScanForm } from './ScanForm.tsx';
import { useScanning } from './scanning.ts';
import { headline, wasStopped } from './story.ts';
import s from './tester.module.css';

const SIDE_BY_SIDE = 760; // as in the styles, where it is 47.5rem

type TesterProps = {
  answered: number;
  /** Of those, how many had never been seen before. */
  first: number;
  /** Nothing answered but, at most, the computer that asked. */
  isSilent: boolean;
  /** What the scanner noticed about where it was looking. */
  advice: Advice[];
  /** All of them. The form only offers the ones this site may use. */
  logins: Credential[] | null;
  /** What came of the last scan in a sentence, for whoever isn't looking at it. */
  news: string;
  /** The same, a line at a time. */
  lines: ReactNode;
  /** Stands where the scan button would when something matters more, such as filling an empty record. */
  instead: ReactNode;
  onAsk: () => void;
};

export function Tester({ answered, first, isSilent, advice, logins, news, lines, instead, onAsk }: TesterProps) {
  const canEdit = useCanEdit();
  const last = useSite((x) => x.live.lastScan);
  const now = useNow();
  const still = useReducedMotion();
  const scan = useScanning();
  const form = useScanForm(logins, canEdit);
  const isBusy = scan.phase === 'starting' || scan.phase === 'scanning';
  const box = useRef<HTMLElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const toTop = () => box.current?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  // Farend also scans by itself when it keeps watch. That fills the page in quietly: only whoever pressed the button is told how it went.
  const { isMine } = scan;
  const before = useRef({ isBusy, ended: scan.ended, scanId: last?.id });
  /** What the keyboard is on in here. Starting or ending a scan takes most of it away. */
  const held = useRef<Element | null>(null);
  const [ending, setEnding] = useState('');
  useEffect(() => {
    const was = before.current;
    if (was.isBusy === isBusy) return;
    before.current = { isBusy, ended: scan.ended, scanId: last?.id };
    if (held.current && !held.current.isConnected && (document.activeElement ?? document.body) === document.body) {
      const next = isBusy ? isMine && stop.current : scan.refusal && box.current?.querySelector<HTMLElement>('[type="submit"]');
      (next || head.current)?.focus({ preventScroll: true });
    }
    const isOver = !isBusy && (scan.ended !== was.ended || last?.id !== was.scanId); // and not turned down before it began
    const end = isOver && isMine ? scan.failure || news : '';
    const isInView = (box.current?.getBoundingClientRect().bottom ?? 0) > innerHeight / 4;
    setEnding(isInView ? end : '');
    if (end && !isInView) say(end, { tone: scan.failure && !wasStopped(end) ? 'bad' : 'plain', action: { label: 'Show', run: () => { toTop(); head.current?.focus({ preventScroll: true }); } } });
  }, [isBusy]);
  const start = (r: ScanRequest) => {
    void scan.start(r);
    // On a phone the form pushes the wires off the screen, and watching them is the point.
    if (box.current && forLetters(box.current.clientWidth) < SIDE_BY_SIDE) toTop();
  };

  const targets = isBusy ? scan.targets : last?.vantage.targets ?? form.plan.targets;
  const machine = (!(isBusy && form.away) && last?.vantage.machine) || 'the computer running Farend'; // a new scan runs from here, wherever the last one did
  const story = scan.failure ? headline(scan.failure) : null;
  const isNever = scan.phase === 'never';
  const silence = isSilent && !story ? advice.find((a) => a.id === 'nobody-answered') : undefined;
  return (
    <section ref={box} className={s.tester} data-busy={isBusy || undefined} data-roomy aria-label="Scan" onFocus={(e) => { held.current = e.target; }} onBlur={() => { held.current = null; }}>
      <div className={s.head}>
        {isBusy ? (
          <>
            <h2 ref={head} tabIndex={-1} className={s.count}><Big n={scan.found} /> <span>answered so far</span></h2>
            {canEdit && <Button ref={stop} icon={<Square size={13} fill="currentColor" aria-hidden="true" />} busy={scan.stopping} onClick={() => void scan.stop()}>{scan.stopping ? 'Stopping' : 'Stop'}</Button>}
          </>
        ) : isNever || story || isSilent ? (
          <>
            <h2 ref={head} tabIndex={-1} className={s.title}>{isNever ? 'Not scanned yet' : story?.title ?? silence?.title ?? 'Nothing answered'}</h2>
            <p>{isNever ? (canEdit ? 'Farend calls every address on the network and notes what answers. It only looks. Nothing goes in the record until you say so.' : 'Once someone who can edit this site has scanned its network, what they found will be here.')
              : story ? [story.text, last && `What you see here is from the scan that finished ${ago(last.finishedAt, now)}.`].filter(Boolean).join(' ')
                : silence?.text ?? (!advice.length && 'The computer running Farend may not be plugged into this network, or the network may keep its devices from seeing each other, as guest Wi-Fi often does.')}</p>
          </>
        ) : (
          <h2 ref={head} tabIndex={-1} className={s.count}><Big n={answered} /> <span>{answered === 1 ? 'thing' : 'things'} answered{first > 0 && <small>, {first} for the first time</small>}</span></h2>
        )}
        <p role="status" className="only-read-aloud">{isBusy ? isMine && `Scanning. ${scan.doing}.` : ending}</p>
      </div>
      <div className={s.rest}>
        {isBusy ? <ul className={s.names} aria-label="Latest to answer">{scan.names.map((n) => <li key={n} className="num">{n}</li>)}</ul> : (
          <>
            {lines}
            {!isNever && advice.filter((a) => a !== silence).map((a) => <AdviceNote key={a.id} advice={a} />)}
            {instead}
            {canEdit && (
              <ScanForm form={form} startsOpen={isNever || (!story && isSilent)} look={instead ? 'line' : 'main'} refusal={scan.refusal} onEdit={scan.clearRefusal} onStart={start} onAsk={onAsk} />
            )}
          </>
        )}
      </div>
      <div className={s.wires}>
        {(canEdit || last || isBusy) && <p className={s.ends}><span>From <b>{machine}</b></span><span>to <b className="num">{placeWords(targets, form.list) || 'a network you choose'}</b></span></p>}
        <WireMap stages={scan.wires} label={isBusy ? 'Steps of the scan so far' : last || story ? 'How the last scan went, step by step' : 'The eight steps of a scan'} />
      </div>
    </section>
  );
}

/** The comma in a long number hangs below the line, so it needs a little more room there. */
const Big = ({ n }: { n: number }) => <b className="num" data-comma={n > 999 || undefined}>{n.toLocaleString('en-AU')}</b>;
