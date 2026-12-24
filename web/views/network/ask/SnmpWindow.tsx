// Adding a login for switches that speak SNMP: a read-only name, or a version 3 user.
import { useRef, useState } from 'react';
import { Dialog, Field, Segments, Select, TextInput, useChanged } from '../../../ui/index.ts';
import { Added, AttemptButtons, AttemptNews } from './Added.tsx';
import s from './ask.module.css';
import { EverySite, SecretInput } from './pieces.tsx';
import { AUTH_WORDS, NEW_SNMP, PRIV_WORDS, readSnmp, secretNote, type SnmpForm, type SnmpProblems } from './snmp.ts';
import { SwitchPicker, useSwitchPicker } from './SwitchPicker.tsx';
import { freshName } from './unifi.ts';
import { useAttempt, type AddingProps } from './useAttempt.ts';

export function SnmpWindow(p: AddingProps) {
  const [f, setForm] = useState<SnmpForm>(() => ({ ...NEW_SNMP, name: freshName('Switches', p.logins.map((l) => l.name)) }));
  const changed = useChanged(f);
  const [wrong, setWrong] = useState<SnmpProblems>({});
  const picked = useSwitchPicker(true);
  const { attempt, busy, isKept, everywhere, setEverywhere, run, keep, close } = useAttempt(p);
  const form = useRef<HTMLDivElement>(null);

  /** Changes one box and takes back what was said about it. */
  const set = <K extends keyof SnmpForm>(k: K, v: SnmpForm[K]) => { setForm((x) => ({ ...x, [k]: v })); setWrong((x) => ({ ...x, [k]: '' })); };
  const submit = () => {
    if (busy) return;
    const { login, problems } = readSnmp(f);
    setWrong(problems);
    const canTry = picked.check();
    const fix = (['community', 'user', 'authKey', 'privKey', 'switch', 'name'] as const).find((k) => (k === 'switch' ? !canTry : problems[k]));
    if (fix) { form.current?.querySelector<HTMLInputElement>(`[name="${fix}"]`)?.focus(); return; }
    if (login) void run(login, picked.on);
  };

  if (isKept && attempt?.saved) return <Added {...p} login={attempt.saved} attempt={attempt} />;
  const secret = (k: 'community' | 'authKey' | 'privKey', label: string, hint = '', know = '') => {
    const note = secretNote(f[k]) || hint;
    return (
      <Field label={label} error={wrong[k]} hint={know ? <>{note}<span className={s.know}>{know}</span></> : note}>
        <SecretInput what={k === 'community' ? 'name' : 'password'} name={k} value={f[k]} disabled={busy} maxLength={200} onChange={(e) => set(k, e.target.value)} />
      </Field>
    );
  };
  return (
    <Dialog title="Add an SNMP login" width={560} keepOpen unsaved={changed} onClose={close} onSubmit={submit} foot={<AttemptButtons attempt={attempt} busy={busy} isTried={!!(picked.on || picked.problem)} onKeep={keep} onClose={close} />}>
      <p>SNMP is how a switch answers questions about its own ports. It’s often off until someone turns it on, usually on the switch’s own web page under Management, System or Administration.</p>
      <div ref={form} className={s.form}>
        <div>
          <Segments label="What the switch asks for" value={f.way} onChange={(way) => { set('way', way); setWrong({}); }} options={[{ value: 'community', label: 'A read-only name', disabled: busy }, { value: 'v3', label: 'A version 3 user', disabled: busy }]} />
        </div>
        {f.way === 'community'
          ? secret('community', 'Read-only name', 'Switches call this the read-only community. Capitals matter. Farend already tries “public” by itself.', 'It’s sent as plain text to everything in a scan, and any editor can use it.')
          : (
            <>
              <Field label="User name" error={wrong.user} hint={<>Everything here has to match what was typed into the switch.{f.auth !== 'none' && <span className={s.know}>A scan tries it on every device it finds. The passwords are never sent as they are, but any of those devices could try to guess them, so long ones are safer.</span>}</>}>
                <TextInput name="user" value={f.user} disabled={busy} maxLength={120} autoCapitalize="off" spellCheck={false} onChange={(e) => set('user', e.target.value)} />
              </Field>
              <div className={s.pair}>
                <Field label="Authentication"><Select value={f.auth} disabled={busy} onChange={(e) => set('auth', e.target.value as SnmpForm['auth'])}>{AUTH_WORDS.map(([v, word]) => <option key={v} value={v}>{word}</option>)}</Select></Field>
                {f.auth !== 'none' && secret('authKey', 'Authentication password')}
              </div>
              {f.auth !== 'none' && (
                <div className={s.pair}>
                  <Field label="Encryption"><Select value={f.priv} disabled={busy} onChange={(e) => set('priv', e.target.value as SnmpForm['priv'])}>{PRIV_WORDS.map(([v, word]) => <option key={v} value={v}>{word}</option>)}</Select></Field>
                  {f.priv !== 'none' && secret('privKey', 'Encryption password')}
                </div>
              )}
            </>
          )}
        <SwitchPicker picked={picked} label="Try it on" disabled={busy} />
        <Field label="What to call it" error={wrong.name}><TextInput name="name" value={f.name} disabled={busy} maxLength={120} onChange={(e) => set('name', e.target.value)} /></Field>
        <EverySite checked={everywhere} disabled={busy} onChange={setEverywhere} />
        <AttemptNews attempt={attempt} busy={busy} asking={picked.on ? `Asking ${picked.called}. This can take up to half a minute.` : 'Saving it'} />
      </div>
    </Dialog>
  );
}
