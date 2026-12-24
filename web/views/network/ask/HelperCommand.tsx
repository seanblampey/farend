// The command that starts a new helper. Its token is in there, and this is the only time anyone sees it.
import { Check, Copy } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { Probe } from '../../../../shared/schema.ts';
import { capital } from '../../../../shared/words.ts';
import { useSession } from '../../../app/session.tsx';
import { Button, Dialog, Field, Segments, Select, TextInput, writeClipboard } from '../../../ui/index.ts';
import s from './ask.module.css';
import { commandFor, commandParts, farendAddress, isOnlyHere, tidyFarend, type System } from './command.ts';
import { useMoveTo } from './focus.ts';
import type { NewHelper } from './HelperWindow.tsx';
import { News, type Tone } from './pieces.tsx';
import { everyChoices, everyWords } from './watch.ts';

const POLL = 5000;
const ONCE = 'once';

export function HelperCommand({ probe, token, onClose }: NewHelper & { onClose: () => void }) {
  const { backend, app } = useSession();
  const isSample = backend.mode === 'sample';
  const isUseless = (address: string): boolean => !isSample && isOnlyHere(address);
  const [address, setAddress] = useState(() => farendAddress({ publicUrl: app?.settings.publicUrl ?? '', origin: location.origin, addresses: app?.addresses ?? [] }));
  const [fixFirst] = useState(() => isUseless(address));
  const [system, setSystem] = useState<System>('unix');
  const [every, setEvery] = useState('15');
  const [copied, setCopied] = useState<'now' | 'before' | null>(null);
  const [asked, setAsked] = useState(false);
  const heard = useFirstReport(probe);
  const box = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  useMoveTo(fixFirst ? box : main);
  useEffect(() => { if (copied !== 'now') return; const t = setTimeout(() => setCopied('before'), 2000); return () => clearTimeout(t); }, [copied]);

  const at = tidyFarend(address);
  const onlyHere = isUseless(at.value);
  const choices = { server: at.value, token, every: every === ONCE ? null : Number(every) };
  const command = commandFor(system, choices);
  const isSafe = copied !== null || heard !== null;
  const copy = async () => { if (await writeClipboard(command)) { setCopied('now'); setAsked(false); } };
  // The token can't be shown again, so closing without it is worth one question.
  const close = () => { if (isSafe || isSample || asked) onClose(); else setAsked(true); };
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setCopied(null); };
  const isAsking = asked && !isSafe;
  const [tone, news]: [Tone, string] = isSample ? ['plain', 'This is the sample, so nothing can report back here. Farend on your own computer gives you a command that works.']
    : heard ? ['good', `${heard.machine || 'It'} has reported in. What it found is on this page.`]
      : isAsking ? ['bad', 'The command hasn’t been copied. Once this is closed its token is gone, and you would have to remove the helper and add another.']
        : onlyHere ? ['plain', 'Type the address other computers open Farend at, or the helper has nowhere to report to. If they can’t yet, start Farend with FAREND_HOST=0.0.0.0 to let them in.']
          : ['busy', 'Waiting to hear from it. The first look can take a few minutes, and you can close this once you have the command.'];
  return (
    <Dialog title={`Start the helper at “${probe.name}”`} width={640} keepOpen onClose={close} foot={<Button look={isSafe ? 'main' : 'line'} onClick={close}>{isAsking ? 'Close without copying' : 'Done'}</Button>}>
      <p>On a computer there, open {system === 'unix' ? 'a terminal' : 'PowerShell'} and paste this. An ordinary account is enough. It needs Node 22.18 or newer, and if it has version 26, at least 26.15.1. Node is free from <a href="https://nodejs.org" target="_blank" rel="noreferrer" className={s.inText}>nodejs.org</a>.</p>
      <div className={s.command}>
        <Segments label="What that computer runs" value={system} onChange={change(setSystem)} options={[{ value: 'unix', label: 'Linux or Mac' }, { value: 'windows', label: 'Windows PowerShell' }]} />
        <p className={`${s.line} num`} tabIndex={0} aria-label="The command" onCopy={(e) => { e.clipboardData.setData('text/plain', command); e.preventDefault(); setCopied('before'); }}>
          {commandParts(system, choices).map((pieces, i) => <span key={i}>{pieces.map((piece) => <Fragment key={piece}><span>{piece}</span>{' '}</Fragment>)}</span>)}
        </p>
        <div className={s.commandFoot}>
          <Button ref={main} look={isSafe || onlyHere ? 'line' : 'main'} disabled={!!at.problem} icon={copied === 'now' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} onClick={() => void copy()}>{copied === 'now' ? 'Copied' : 'Copy the command'}</Button>
          <span>The token inside it is shown this once and never again.</span>
        </div>
      </div>
      <div className={s.pair}>
        <Field label="This Farend’s address" error={at.problem || (onlyHere ? 'Only this computer can use that address.' : '')} hint="The other computer has to be able to reach it.">
          <TextInput ref={box} value={address} inputMode="url" autoCapitalize="off" spellCheck={false} className="num" onChange={(e) => change(setAddress)(e.target.value)} onBlur={() => { if (!at.problem) setAddress(at.value); }} />
        </Field>
        <Field label="How often it looks">
          <Select value={every} onChange={(e) => change(setEvery)(e.target.value)}>
            {everyChoices(15).map((m) => <option key={m} value={m}>{capital(everyWords(m))}</option>)}
            <option value={ONCE}>Just once</option>
          </Select>
        </Field>
      </div>
      <News tone={tone} show={isAsking || heard}>{news}</News>
      <p className={s.note}>{every === ONCE ? 'It looks once and stops. The same command looks again.' : 'It runs until that window closes or the computer restarts. The same command starts it again.'}</p>
    </Dialog>
  );
}

/** Asks every few seconds whether it has reported yet. Null until it has. */
function useFirstReport(probe: Probe): Probe | null {
  const { backend } = useSession();
  const [heard, setHeard] = useState<Probe | null>(null);
  useEffect(() => {
    if (heard || backend.mode !== 'server') return;
    const timer = setInterval(() => {
      if (document.hidden) return;
      backend.probes(probe.siteId).then((all) => setHeard(all.find((h) => h.id === probe.id && h.lastReportAt) ?? null), () => { /* it will ask again */ });
    }, POLL);
    return () => clearInterval(timer);
  }, [backend, probe, heard]);
  return heard;
}
