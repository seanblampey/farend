// The address that goes into the QR codes on door signs and rack sheets, with a code to try it out.
import { useId, useRef, useState, type ReactNode } from 'react';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useWide } from '../../app/wide.ts';
import { QrCode } from '../../draw/QrCode.tsx';
import { Button, Field, TextInput, say } from '../../ui/index.ts';
import { addressForOthers, choices, isOnlyHere, tidyAddress } from './address.ts';
import { Section } from './Section.tsx';
import s from './settings.module.css';

/** When it is too long for one line it breaks after its //, not in the middle of a name. */
function Written({ address }: { address: string }) {
  const at = address.indexOf('//') + 2;
  return <span className="num">{address.slice(0, at)}<wbr />{address.slice(at)}</span>;
}

export function Address() {
  const { backend, app, refresh } = useSession();
  const wide = useWide();
  const group = useId();
  const box = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState<string | null>(null); // chosen a moment ago, until the rest of Farend has heard
  const chosen = sent ?? app?.settings.publicUrl ?? '';
  const addresses = app?.addresses ?? [];
  const offered = choices(location.origin, addresses);
  const isOwn = chosen !== '' && !offered.includes(chosen);
  const [typing, setTyping] = useState(isOwn);
  const [typed, setTyped] = useState(isOwn ? chosen : '');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sample = backend.mode === 'sample';
  const onlyHere = addresses.find(isOnlyHere);
  const result = addressForOthers({ publicUrl: chosen, here: location.origin, addresses });

  const save = async (publicUrl: string, undoing = false): Promise<void> => {
    if (publicUrl === chosen && !undoing) return;
    const before = chosen;
    setSent(publicUrl);
    try {
      await backend.saveSettings({ publicUrl });
      await refresh();
      say(publicUrl ? `Codes now open ${publicUrl}` : 'Farend works the address out again', undoing ? {} : { action: { label: 'Undo', run: () => { setTyping(before !== '' && !offered.includes(before)); void save(before, true); } } });
    } catch (e) {
      say(asBackendError(e).message, { tone: 'bad' });
    }
    setSent((now) => (now === publicUrl ? null : now));
  };
  const pick = (address: string) => { setTyping(false); setProblem(null); void save(address); };
  const saveTyped = async () => {
    const { url, problem: slip } = tidyAddress(typed);
    setProblem(slip);
    if (!url) { box.current?.focus(); return; }
    setTyped(url);
    setBusy(true);
    await save(url);
    setBusy(false);
  };
  const row = (value: string, words: ReactNode, note?: string) => (
    <label key={value} className={s.choice}>
      <input type="radio" name={group} checked={!typing && chosen === value} onChange={() => pick(value)} />
      <span><span>{words}</span>{note && <span>{note}</span>}</span>
    </label>
  );

  return (
    <Section id="address" title="Address on QR codes" about={<p>Scanning a door sign or a rack sheet opens this address, so it has to be one a phone on your network can reach.</p>}>
      <div className={s.address}>
        <div>
          <div role="radiogroup" aria-label="Address on QR codes" className={s.choices}>
            {row('', 'Let Farend work it out', sample ? 'The address you opened Farend at' : 'The address you have open when you make a code')}
            {offered.map((a) => row(a, <Written address={a} />, a === location.origin ? 'The one you’re using now' : undefined))}
            <label className={s.choice}>
              <input type="radio" name={group} checked={typing} onChange={() => { setTyping(true); setTimeout(() => box.current?.focus(), 0); }} />
              <span><span>Another address</span>{!typing && <span>Such as a name you’ve given this computer</span>}</span>
            </label>
          </div>
          {typing && (
            <form className={s.other} noValidate onSubmit={(e) => { e.preventDefault(); void saveTyped(); }}>
              <Field label="Address" hideLabel error={problem}>
                <TextInput ref={box} type="url" inputMode="url" placeholder="http://farend.example" value={typed} autoCapitalize="none" spellCheck={false} onChange={(e) => { setTyped(e.target.value); setProblem(null); }} />
              </Field>
              <Button type="submit" busy={busy}>Use this one</Button>
            </form>
          )}
          {sample ? <p className={s.small}>On your own Farend, the addresses it can be opened at are listed here too.</p>
            : offered.length === 0 && <p className={s.warn}>Only this computer can open Farend for now, so a code would lead nowhere. To let phones in, start it with FAREND_HOST=0.0.0.0. Its address will then show up here.</p>}
          {onlyHere && offered.length > 0 && <p className={s.small}><span className="num">{onlyHere}</span> isn’t offered, because on a phone “localhost” means the phone.</p>}
        </div>
        {wide && result && (
          <figure className={s.try}>
            <QrCode text={result} label={`A code that opens ${result}`} />
            <figcaption><span>This opens <b><Written address={result} /></b></span><span>Point a phone at it. If Farend comes up, your codes will work.</span></figcaption>
          </figure>
        )}
      </div>
    </Section>
  );
}
