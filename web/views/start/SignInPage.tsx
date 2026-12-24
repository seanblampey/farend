// The way in for people who have a login, and honest help for those who have lost theirs.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { ChevronDown } from 'lucide-react';
import type { BackendError } from '../../app/backend.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { Button, Field, TextInput, useTitle } from '../../ui/index.ts';
import { emailProblem, isInside, resetCommand } from './checks.ts';
import { CopyLine } from './CopyLine.tsx';
import { Door, Notice } from './Door.tsx';
import s from './form.module.css';
import { PasswordInput } from './PasswordInput.tsx';
import type { Plug } from './Wall.tsx';

export function SignInPage() {
  const { backend, problem, wasPutOut, refresh } = useSession();
  const emailBox = useRef<HTMLInputElement>(null);
  const passwordBox = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [slips, setSlips] = useState<{ email?: string | null; password?: string | null }>({});
  const [plug, setPlug] = useState<Plug>('out');
  const [refused, setRefused] = useState<BackendError | null>(null);
  const next = new URLSearchParams(location.search).get('next');
  useTitle('Sign in');
  // Ready to type at a keyboard. On a phone this would cover half the page before anyone has read it.
  useEffect(() => { if (matchMedia('(pointer: fine)').matches) emailBox.current?.focus(); }, []);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (plug === 'trying' || plug === 'in') return;
    // Read from the form itself, because some password managers fill boxes in without telling the page.
    const typed = Object.fromEntries(new FormData(e.currentTarget)) as { email: string; password: string };
    const found = { email: emailProblem(typed.email), password: typed.password ? null : 'Type your password' };
    setRefused(null);
    setSlips(found);
    if (found.email || found.password) { (found.email ? emailBox : passwordBox).current?.focus(); return; }
    setPlug('trying');
    try {
      await backend.signIn(typed.email, typed.password);
    } catch (err) {
      const why = asBackendError(err);
      setPlug('refused');
      setRefused(why);
      if (why.kind === 'wrong-password') passwordBox.current?.select();
      return;
    }
    setPlug('in');
    await refresh();
  };
  const onChange = () => { setSlips({}); if (plug === 'refused') setPlug('out'); };

  const onward = isInside(next) && (wasPutOut ? 'Sign in, and you’ll be back where you were.' : 'You’ll go straight on to the page you opened.');
  return (
    <Door title="Sign in" plug={plug} tape={location.hostname} intro={[wasPutOut && 'You have been signed out.', onward].filter(Boolean).join(' ')}>
      <form className={s.form} noValidate onSubmit={submit} onChange={onChange}>
        <Field label="Email" error={slips.email}>
          <TextInput ref={emailBox} name="email" type="email" className={s.box} autoComplete="username" autoCapitalize="none" spellCheck={false} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" error={slips.password}>
          <PasswordInput ref={passwordBox} name="password" className={s.box} autoComplete="current-password" />
        </Field>
        {refused && <Notice tone={refused.kind === 'slow-down' ? 'slow' : 'bad'}>{refused.message}</Notice>}
        {plug === 'in' && problem && <Notice><span>You’re signed in, but Farend stopped answering just after.</span><Button size="small" onClick={() => void refresh()}>Try again</Button></Notice>}
        <div className={s.go}><Button type="submit" look="main" size="large" busy={plug === 'trying'} disabled={plug === 'in'}>{plug === 'trying' ? 'Signing in' : plug === 'in' ? 'You’re in' : 'Sign in'}</Button></div>
      </form>
      <div className={s.help}>
        <details>
          <summary>Forgotten your password?<ChevronDown size={16} aria-hidden="true" /></summary>
          <div>
            <p>Farend never sends mail, so it can’t send you a new one. An admin can set one for you in Settings, under People.</p>
            <p>If you are the only admin, stop Farend on the computer it runs on. Then run this in its folder, and start it again:</p>
            <CopyLine text={resetCommand(email)} what="the command" />
            <p>It prints a new password. For Docker, the command is in docs/RUNNING.md.</p>
          </div>
        </details>
        <p>No login? <Link to="~/demo">Look around the sample site</Link></p>
      </div>
    </Door>
  );
}
