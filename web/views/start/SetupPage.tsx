// The first screen on a new Farend, before anyone has a login.
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useReducedMotion } from '../../app/theme.ts';
import { Button, Field, PortLight, TextInput, useTitle } from '../../ui/index.ts';
import type { BackendError } from '../../app/backend.ts';
import { emailProblem, lengthWords, nameProblem, passwordProblem } from './checks.ts';
import { Door, Notice } from './Door.tsx';
import s from './form.module.css';
import { PasswordInput } from './PasswordInput.tsx';
import type { Plug } from './Wall.tsx';

const BOXES = ['code', 'name', 'email', 'password'] as const;
const NO_CODE = 'Type the setup code';
type Slips = Partial<Record<(typeof BOXES)[number], string | null>>;

export function SetupPage() {
  const { backend, app, problem, refresh } = useSession();
  const codeNeeded = app?.setupCodeNeeded ?? false;
  const still = useReducedMotion();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [slips, setSlips] = useState<Slips>({});
  const [plug, setPlug] = useState<Plug>('out');
  const [refused, setRefused] = useState<BackendError | null>(null);
  useTitle('Set up');

  const point = (found: Slips) => {
    setSlips(found);
    const first = BOXES.find((b) => found[b]);
    if (first) form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
    return !!first;
  };
  /** Once something is changed, the old complaint about it no longer holds. */
  const onChange = (e: ChangeEvent<HTMLFormElement>) => {
    const box = (e.target as unknown as HTMLInputElement).name as (typeof BOXES)[number];
    if (slips[box]) setSlips({ ...slips, [box]: null });
    if (plug === 'refused') setPlug('out');
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (plug === 'trying' || plug === 'in') return;
    const typed = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const given = { name: typed.name.trim(), email: typed.email, password: typed.password, code: typed.code?.trim() ?? '' };
    setRefused(null);
    if (point({ code: codeNeeded && !given.code ? NO_CODE : null, name: nameProblem(given.name) && 'Type your name', email: emailProblem(given.email), password: passwordProblem(given.password) })) return;
    setPlug('trying');
    try {
      await backend.setup(given);
    } catch (err) {
      const why = asBackendError(err);
      setPlug('refused');
      if (why.kind === 'setup-code') point({ code: why.message }); else setRefused(why);
      return;
    }
    setPlug('in');
    if (!still) await new Promise((done) => { setTimeout(done, 650); }); // long enough to see the light go green
    await refresh();
  };
  const long = lengthWords(password);

  return (
    <Door title="You’re the first one in" plug={plug} tape={name.trim().split(/\s+/)[0] || 'Nobody yet'}
      intro="Farend draws your network closet in 3D and shows what is on the far end of every cable. Make yourself a login to start.">
      <form ref={form} className={s.form} noValidate onSubmit={submit} onChange={onChange}>
        {/* When the code is wrong, the server says where to find the right one itself. */}
        {codeNeeded && (
          <Field label="Setup code" error={slips.code} hint={(!slips.code || slips.code === NO_CODE) && 'It’s shown where Farend was started, so that nobody else on the network can set it up first.'}>
            <TextInput name="code" className={`${s.box} ${s.code}`} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
          </Field>
        )}
        <Field label="Your name" error={slips.name} hint="Goes beside the changes you make.">
          <TextInput name="name" className={s.box} autoComplete="name" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email" error={slips.email} hint="Only a name to sign in with. Farend never sends mail.">
          <TextInput name="email" type="email" className={s.box} autoComplete="username" autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field label="Password" error={slips.password} hint={<span className={s.long}><PortLight state={long.enough ? 'good' : password ? 'slow' : 'off'} />{long.words}<span className="only-read-aloud" role="status">{long.enough && 'That is long enough'}</span></span>}>
          <PasswordInput name="password" className={s.box} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {refused && <Notice tone={refused.kind === 'slow-down' ? 'slow' : 'bad'}>{refused.message}</Notice>}
        {plug === 'in' && problem && <Notice><span>Your login is made, but Farend stopped answering just after.</span><Button size="small" onClick={() => void refresh()}>Try again</Button></Notice>}
        <div className={s.go}>
          {refused?.kind === 'already-set-up'
            ? <Button look="main" size="large" onClick={() => void refresh()}>Go to sign in</Button>
            : <Button type="submit" look="main" size="large" busy={plug === 'trying'} disabled={plug === 'in'}>{plug === 'trying' ? 'Setting up' : plug === 'in' ? 'You’re in' : 'Set up Farend'}</Button>}
          {refused?.kind !== 'already-set-up' && <p>You’ll be the admin. Add other people whenever you like.</p>}
        </div>
      </form>
    </Door>
  );
}
