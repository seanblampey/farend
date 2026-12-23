import { useEffect, useRef, useState } from 'react';
import type { User } from '../../../shared/schema.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { Button, Dialog } from '../../ui/index.ts';
import { passwordProblem } from '../start/checks.ts';
import { HandOver, HandOverFoot } from './HandOver.tsx';
import { makePassphrase } from '../../../shared/passphrase.ts';
import { PassphraseField } from './PassphraseField.tsx';

/** For someone who has forgotten theirs, or shouldn't have the old one any more. */
export function NewPassword({ person, onClose }: { person: User; onClose: () => void }) {
  const { backend } = useSession();
  const [password, setPassword] = useState(() => makePassphrase());
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  // Ready to type over with a keyboard. On a phone the words will mostly do as they are, and its keyboard would cover them.
  useEffect(() => { if (matchMedia('(pointer: fine)').matches) box.current?.focus(); }, []);

  const submit = async () => {
    const slip = passwordProblem(password);
    setProblem(slip);
    if (slip) { box.current?.focus(); return; }
    setBusy(true);
    try { await backend.updatePerson(person.id, { password }); setDone(true); } catch (e) { setProblem(asBackendError(e).message); setBusy(false); }
  };
  // The same window, so it stays put while what is inside it changes.
  if (done) return <Dialog title={`${person.name} has a new password`} keepOpen onClose={onClose} foot={<HandOverFoot person={person} password={password} onClose={onClose} />}><HandOver person={person} password={password} /></Dialog>;
  return (
    <Dialog title={`A new password for ${person.name}`} keepOpen onClose={onClose} onSubmit={submit}
      foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Set this password</Button></>}>
      <p>The old one stops working straight away, and they’re signed out wherever they are.</p>
      <PassphraseField ref={box} value={password} problem={problem} onChange={(v) => { setPassword(v); setProblem(null); }} />
    </Dialog>
  );
}
