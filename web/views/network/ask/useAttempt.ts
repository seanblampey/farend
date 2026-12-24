// Adding a login from a window: save it, try it, and tidy up if the window is closed before it works.
import { useEffect, useRef, useState } from 'react';
import type { Credential, NewCredential } from '../../../../shared/schema.ts';
import { useSession } from '../../../app/session.tsx';
import { useSite } from '../../../app/site.tsx';
import { say } from '../../../ui/index.ts';
import { saveAndTry, takeBack, type Attempt } from './attempt.ts';
import { useKeepFocus } from './focus.ts';

export type AddingProps = {
  /** The logins saved so far that this site may use. */
  logins: Credential[];
  /** A login is here to stay, along with what it said when it was tried. */
  onKept: (login: Credential, attempt: Attempt) => void;
  /** The list may not be what it was. */
  onChange: () => void;
  /** A scan has been started from the window. */
  onScan: () => void;
  onClose: () => void;
};

export function useAttempt({ onKept, onChange, onClose }: Pick<AddingProps, 'onKept' | 'onChange' | 'onClose'>) {
  const { backend } = useSession();
  const siteId = useSite((x) => x.site.id);
  const [everywhere, setEverywhere] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  useKeepFocus(busy);
  const isOpen = useRef(true);
  useEffect(() => { isOpen.current = true; return () => { isOpen.current = false; }; }, []);

  const forget = async (a: Attempt | null) => {
    if (!a?.saved) return;
    const trouble = await takeBack(backend, a);
    if (!trouble) return;
    say(trouble, { tone: 'bad' });
    onChange();
  };
  const isKept = attempt?.outcome === 'works' || attempt?.outcome === 'untried';
  return {
    attempt, busy, isKept,
    /** Whether it is for every site, or just the one that is open. */
    everywhere, setEverywhere,
    run: async (login: NewCredential, on = '') => {
      setBusy(true);
      const next = await saveAndTry(backend, { ...login, siteId: everywhere ? null : siteId }, on, attempt);
      if (!isOpen.current) { await forget(next); return; }
      setBusy(false);
      setAttempt(next);
      if (next.saved && (next.outcome === 'works' || next.outcome === 'untried')) onKept(next.saved, next);
    },
    /** Saves it for later although it didn't work. */
    keep: () => {
      if (attempt?.saved) { onKept(attempt.saved, attempt); say(`“${attempt.saved.name}” is saved, but it hasn’t worked yet`); }
      onClose();
    },
    /** Closing before it has worked means it was never wanted. */
    close: () => {
      if (!isKept && !busy) void forget(attempt);
      onClose();
    },
  };
}
