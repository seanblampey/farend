import { useEffect, useId, useRef, useState } from 'react';
import type { Role, User } from '../../../shared/schema.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { Button, Dialog, Field, TextInput } from '../../ui/index.ts';
import { emailProblem, nameProblem, passwordProblem } from '../start/checks.ts';
import { Notice } from '../start/Door.tsx';
import { HandOver, HandOverFoot } from './HandOver.tsx';
import { makePassphrase } from '../../../shared/passphrase.ts';
import { PassphraseField } from './PassphraseField.tsx';
import { ROLES, ROLE_ORDER } from './roles.ts';
import s from './settings.module.css';

type Slips = { name?: string | null; email?: string | null; password?: string | null };

/** Two steps in one window: who they are and what they may do, then what to pass on to them. */
export function AddPerson({ onAdded, onClose }: { onAdded: (user: User) => void; onClose: () => void }) {
  const { backend } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('viewer');
  const [password, setPassword] = useState(() => makePassphrase());
  const [slips, setSlips] = useState<Slips>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<User | null>(null);
  const boxes = { name: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), password: useRef<HTMLInputElement>(null) };
  const group = useId();
  useEffect(() => { boxes.name.current?.focus(); }, []);

  const point = (found: Slips) => {
    setSlips(found);
    const first = (['name', 'email', 'password'] as const).find((x) => found[x]);
    if (first) boxes[first].current?.focus();
    return !!first;
  };
  const submit = async () => {
    setProblem(null);
    if (point({ name: nameProblem(name), email: emailProblem(email), password: passwordProblem(password) })) return;
    setBusy(true);
    try {
      const user = await backend.addPerson({ name: name.trim(), email, password, role });
      onAdded(user);
      setAdded(user);
    } catch (e) {
      const why = asBackendError(e);
      if (why.kind === 'exists') point({ email: why.message }); else setProblem(why.message);
      setBusy(false);
    }
  };

  // The same window, so it stays put while what is inside it changes.
  if (added) return <Dialog title={`${added.name} can sign in now`} keepOpen onClose={onClose} foot={<HandOverFoot person={added} password={password} onClose={onClose} />}><HandOver person={added} password={password} /></Dialog>;
  return (
    <Dialog title="Add someone" keepOpen onClose={onClose} onSubmit={submit}
      foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Add them</Button></>}>
      <Field label="Name" error={slips.name}>
        <TextInput ref={boxes.name} name="person" value={name} onChange={(e) => { setName(e.target.value); setSlips({ ...slips, name: null }); }} />
      </Field>
      <Field label="Email" error={slips.email} hint="Only a name to sign in with. Farend never sends mail.">
        <TextInput ref={boxes.email} name="person-email" type="email" value={email} autoCapitalize="none" spellCheck={false} onChange={(e) => { setEmail(e.target.value); setSlips({ ...slips, email: null }); }} />
      </Field>
      <fieldset className={s.roles}>
        <legend>What they can do</legend>
        {ROLE_ORDER.map((r) => (
          <label key={r} className={s.role}><input type="radio" name={group} checked={role === r} onChange={() => setRole(r)} /><span><b>{ROLES[r].name}:</b> {ROLES[r].can}</span></label>
        ))}
      </fieldset>
      <PassphraseField ref={boxes.password} value={password} problem={slips.password} onChange={(v) => { setPassword(v); setSlips({ ...slips, password: null }); }} />
      {problem && <Notice>{problem}</Notice>}
    </Dialog>
  );
}
