import { useEffect, useRef, useState } from 'react';
import { asBackendError, useSession } from '../../app/session.tsx';
import { Button, Dialog, Field, PortLight, say } from '../../ui/index.ts';
import { lengthWords, passwordProblem } from '../start/checks.ts';
import { Notice } from '../start/Door.tsx';
import { PasswordInput } from '../start/PasswordInput.tsx';
import s from './settings.module.css';

/** Your own password. It needs the one you have now, so a computer left open can't be used to lock you out. */
export function ChangePassword({ onClose }: { onClose: () => void }) {
  const { backend, user } = useSession();
  const [next, setNext] = useState('');
  const [slips, setSlips] = useState<{ current?: string | null; next?: string | null }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const currentBox = useRef<HTMLInputElement>(null);
  const nextBox = useRef<HTMLInputElement>(null);
  useEffect(() => { currentBox.current?.focus(); }, []);

  const submit = async () => {
    // Straight from the boxes, because some password managers fill them in without telling the page.
    const [typed, wanted] = [currentBox.current?.value ?? '', nextBox.current?.value ?? ''];
    const found = { current: typed ? null : 'Type the password you use now', next: passwordProblem(wanted) ?? (wanted === typed ? 'That is the one you already use' : null) };
    setProblem(null);
    setSlips(found);
    if (found.current || found.next) { (found.current ? currentBox : nextBox).current?.focus(); return; }
    setBusy(true);
    try {
      await backend.changePassword(typed, wanted);
      onClose();
      say('Your password is changed. Anywhere else you were signed in is signed out.');
    } catch (e) {
      const why = asBackendError(e);
      if (why.kind === 'wrong-password') { setSlips({ current: why.message }); currentBox.current?.select(); } else setProblem(why.message);
      setBusy(false);
    }
  };
  const long = lengthWords(next);
  return (
    <Dialog title="Change your password" width={440} keepOpen onClose={onClose} onSubmit={submit}
      foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button type="submit" look="main" busy={busy}>Change the password</Button></>}>
      {/* Tells password managers whose password this is. */}
      <input type="text" name="username" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
      <Field label="The one you use now" error={slips.current}>
        <PasswordInput ref={currentBox} name="current" what="current password" autoComplete="current-password" onChange={() => setSlips((x) => ({ ...x, current: null }))} />
      </Field>
      <Field label="New password" error={slips.next} hint={<span className={s.lit}><PortLight state={long.enough ? 'good' : next ? 'slow' : 'off'} />{long.words}</span>}>
        <PasswordInput ref={nextBox} name="next" what="new password" autoComplete="new-password" onChange={(e) => { setNext(e.target.value); setSlips((x) => ({ ...x, next: null })); }} />
      </Field>
      <p className={s.small}>You stay signed in here. Anywhere else you’re signed in will ask for the new one.</p>
      {problem && <Notice>{problem}</Notice>}
    </Dialog>
  );
}
