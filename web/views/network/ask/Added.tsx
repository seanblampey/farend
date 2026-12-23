// What a window for adding a login says while it is being tried, when something is wrong, and once it is saved.
import { useRef, useState } from 'react';
import type { Credential } from '../../../../shared/schema.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, Dialog, say } from '../../../ui/index.ts';
import { loginsNow, withLogin, type Attempt } from './attempt.ts';
import { useMoveTo } from './focus.ts';
import { News, Outcome } from './pieces.tsx';
import type { AddingProps } from './useAttempt.ts';

/** Sits at the end of the form, just above the buttons that caused it. */
export function AttemptNews({ attempt, busy, asking }: { attempt: Attempt | null; busy: boolean; asking: string }) {
  if (busy) return <News tone="busy" show="busy">{asking}</News>;
  return attempt?.outcome === 'wrong' || attempt?.outcome === 'unsaved' ? <News tone="bad" show={attempt}>{attempt.message}</News> : null;
}

export function AttemptButtons({ attempt, busy, isTried = true, onKeep, onClose }: { attempt: Attempt | null; busy: boolean; /** False when there is nothing to try it on. */ isTried?: boolean; onKeep: () => void; onClose: () => void }) {
  return (
    <>
      <Button look="plain" onClick={onClose}>Cancel</Button>
      {attempt?.outcome === 'wrong' && !busy && <Button onClick={onKeep}>Keep it anyway</Button>}
      <Button type="submit" look="main" busy={busy}>{busy ? (isTried ? 'Trying it' : 'Saving it') : attempt ? 'Try again' : isTried ? 'Save and try it' : 'Save it'}</Button>
    </>
  );
}

/** The login is saved. Says what it found, and offers to put it to use. */
export function Added({ login, attempt, logins, onScan, onClose }: Pick<AddingProps, 'logins' | 'onScan' | 'onClose'> & { login: Credential; attempt: Attempt }) {
  const { backend } = useSession();
  const store = useSiteStore();
  const siteId = useSite((x) => x.site.id);
  const { on, request } = useSite((x) => x.live.watch);
  const isScanning = useSite((x) => x.scan !== null);
  const [busy, setBusy] = useState(false);
  const main = useRef<HTMLButtonElement>(null);
  useMoveTo(main);
  const works = attempt.outcome === 'works';
  const canScan = request !== null && !isScanning;
  const scan = async () => {
    const last = store.getState().live.watch.request;
    if (!last) return;
    setBusy(true);
    try {
      await backend.startScan(siteId, withLogin(last, login.id, await loginsNow(backend, [...logins, login])));
      onScan();
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); setBusy(false); }
  };
  // What it can see is in the message above. Not every login can see ports, so nothing is promised here.
  const next = isScanning ? 'The scan that is running now started without it, but the next one will use it.'
    : on ? 'Scans and keeping watch will use it from now on.'
      : request ? 'The next scan will use it.'
        : 'Scan this network next, and Farend will use it.';
  return (
    <Dialog title={works ? 'It works' : attempt.message ? 'Saved, but not tried' : 'Login saved'} onClose={onClose} foot={(
      <>
        <Button ref={canScan ? undefined : main} look={canScan ? 'plain' : 'main'} onClick={onClose}>Done</Button>
        {canScan && <Button ref={main} look="main" busy={busy} onClick={() => void scan()}>Scan now</Button>}
      </>
    )}>
      {attempt.message && <Outcome boxed tone={works ? 'good' : 'plain'}>{attempt.message}</Outcome>}
      <p>“{login.name}” is saved. {next}</p>
    </Dialog>
  );
}
