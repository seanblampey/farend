// Adding a UniFi console: where it is, how to make a key on it, and a try straight away.
import { useRef, useState } from 'react';
import { useSession } from '../../../app/session.tsx';
import { useSite } from '../../../app/site.tsx';
import { Button, Check, Dialog, Field, TextInput } from '../../../ui/index.ts';
import { Added, AttemptButtons, AttemptNews } from './Added.tsx';
import { isPaste } from './address.ts';
import s from './ask.module.css';
import { useStartIn } from './focus.ts';
import { consolesOn } from './found.ts';
import { KeySteps } from './KeySteps.tsx';
import { EverySite, SecretInput } from './pieces.tsx';
import { freshName, tidyConsole, tidyKey } from './unifi.ts';
import { useAttempt, type AddingProps } from './useAttempt.ts';

type Wrong = { address?: string; key?: string; name?: string };

export function UniFiWindow(p: AddingProps) {
  const { backend } = useSession();
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const [found] = useState(() => consolesOn(site, live).slice(0, 4));
  const only = found.length === 1 ? found[0] : null;
  const [address, setAddress] = useState(only?.ip ?? '');
  const [key, setKey] = useState('');
  const [homeMade, setHomeMade] = useState(true);
  const [name, setName] = useState(() => freshName('UniFi console', p.logins.map((l) => l.name)));
  const [wrong, setWrong] = useState<Wrong>({});
  const { attempt, busy, isKept, everywhere, setEverywhere, run, keep, close } = useAttempt(p);
  const form = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLInputElement>(null);
  useStartIn(first);

  const at = tidyConsole(address);
  const clean = tidyKey(key);
  const submit = () => {
    if (busy) return;
    const now: Wrong = { address: at.problem, key: clean.problem, name: name.trim() ? '' : 'Give it a name, so you can tell it from the others.' };
    setWrong(now);
    const fix = (['address', 'key', 'name'] as const).find((k) => now[k]);
    if (fix) { form.current?.querySelector<HTMLInputElement>(`[name="${fix}"]`)?.focus(); return; }
    setAddress(at.value);
    setKey(clean.value);
    void run({ type: 'unifi', name: name.trim(), address: at.value, apiKey: clean.value, allowSelfSigned: homeMade });
  };

  if (isKept && attempt?.saved) return <Added {...p} login={attempt.saved} attempt={attempt} />;
  return (
    <Dialog title="Add a UniFi console" width={600} keepOpen onClose={close} onSubmit={submit} foot={<AttemptButtons attempt={attempt} busy={busy} onKeep={keep} onClose={close} />}>
      <p>The console knows what is plugged into each of its switches. Farend asks it with a key you make for it, and only ever reads.</p>
      <div ref={form} className={s.form}>
        <ol className={s.steps}>
          <li className={s.step}>
            <Field label="Where is the console?" error={wrong.address} hint={only && address === only.ip ? `Farend filled this in. It’s the address of “${only.name}”.` : 'The address you open it at. You can paste the whole thing from your browser.'}>
              <TextInput ref={first} name="address" value={address} disabled={busy} inputMode="url" autoCapitalize="off" spellCheck={false} placeholder="192.168.1.1" className="num"
                onChange={(e) => { const tidy = tidyConsole(e.target.value); setAddress(isPaste(e) && !tidy.problem ? tidy.value : e.target.value); setWrong((x) => ({ ...x, address: '' })); }}
                onBlur={() => { if (address) { setAddress(at.value); setWrong((x) => ({ ...x, address: at.problem })); } }} />
            </Field>
            {!address && found.length > 1 && <div className={s.offers}><span>On this network:</span>{found.map((c) => <Button key={c.ip} size="small" onClick={() => setAddress(c.ip)}>{c.name}, {c.ip}</Button>)}</div>}
          </li>
          <KeySteps openAt={at.problem || backend.mode !== 'server' ? '' : at.value} />
          <li className={s.step}>
            <Field label="Paste the key here" error={wrong.key} hint={(!clean.problem && clean.warning) || 'It’s locked away on the computer Farend runs on, and never shown again.'}>
              <SecretInput what="key" name="key" value={key} disabled={busy}
                onChange={(e) => { const tidy = tidyKey(e.target.value); setKey(isPaste(e) && !tidy.problem ? tidy.value : e.target.value); setWrong((x) => ({ ...x, key: isPaste(e) ? tidy.problem : '' })); }} />
            </Field>
          </li>
        </ol>
        <Check checked={homeMade} disabled={busy} onChange={(e) => setHomeMade(e.target.checked)} label="It has its own home-made certificate"
          hint="Nearly every console does. Nobody else can vouch for a certificate like that, so Farend takes the console’s word for it. Untick this only if you have given it a proper one." />
        <Field label="What to call it" error={wrong.name}><TextInput name="name" value={name} disabled={busy} maxLength={120} onChange={(e) => { setName(e.target.value); setWrong((x) => ({ ...x, name: '' })); }} /></Field>
        <EverySite checked={everywhere} disabled={busy} onChange={setEverywhere} />
        <AttemptNews attempt={attempt} busy={busy} asking={`Asking the console at ${at.value}. This can take up to half a minute.`} />
      </div>
    </Dialog>
  );
}
