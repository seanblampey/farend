// Switches and consoles: the saved logins that let Farend see which port each thing is in.
import { useState } from 'react';
import type { Credential } from '../../../../shared/schema.ts';
import type { BackendError } from '../../../app/backend.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useReducedMotion } from '../../../app/theme.ts';
import { Button, Confirm, say } from '../../../ui/index.ts';
import s from './ask.module.css';
import type { Attempt } from './attempt.ts';
import { Choices } from './Choices.tsx';
import { useWindow } from './focus.ts';
import { LoginRow, type Tried } from './LoginRow.tsx';
import { Outcome } from './pieces.tsx';
import { SnmpWindow } from './SnmpWindow.tsx';
import { TryWindow } from './TryWindow.tsx';
import { UniFiWindow } from './UniFiWindow.tsx';

type LoginsProps = {
  /** The id of the heading above. */
  heading: string;
  logins: Credential[] | null;
  problem: BackendError | null;
  mayChange: boolean;
  /** Fetches the list again, and tells the rest of the page. */
  onChange: () => Promise<void>;
  onKept: (login: Credential) => void;
  /** Fetches the list again after a test, for the time it was last used. */
  onTried: () => void;
};
type Open = { what: 'unifi' | 'snmp' } | { what: 'try' | 'accept' | 'remove'; login: Credential };

export function Logins({ heading, logins, problem, mayChange, onChange, onKept, onTried }: LoginsProps) {
  const { backend } = useSession();
  const still = useReducedMotion();
  const [open, setOpen] = useWindow<Open>(heading);
  const [tried, setTried] = useState<Record<string, Tried>>({});
  const remember = (id: string, t: Tried) => setTried((x) => ({ ...x, [id]: t }));
  if (!logins) return problem ? <Trouble problem={problem} onRetry={() => void onChange()} /> : <Outcome tone="busy">Looking up saved logins</Outcome>;

  const kept = (login: Credential, { outcome, message }: Attempt) => {
    if (message) remember(login.id, { tone: outcome === 'works' ? 'good' : outcome === 'untried' ? 'plain' : 'bad', message });
    onKept(login);
  };
  const tryOn = async (login: Credential, address: string, afresh = false): Promise<Tried> => {
    let t: Tried;
    try {
      const { ok, message, changed } = await backend.testCredential(login.id, address, afresh);
      t = { tone: ok ? 'good' : backend.mode === 'sample' ? 'plain' : 'bad', message, changed };
    } catch (e) {
      const { kind, message } = asBackendError(e);
      t = { tone: 'bad', message };
      if (kind === 'offline') { // Farend itself is away, which says nothing about the login
        if (login.type === 'unifi') say(message, { tone: 'bad' }); // the others have a window open to say it in
        return t;
      }
    }
    remember(login.id, t);
    onTried();
    return t;
  };
  const remove = async ({ id, name }: Credential) => {
    try { await backend.removeCredential(id); say(`“${name}” removed`); } catch (e) {
      const { kind, message } = asBackendError(e);
      say(message, { tone: 'bad' });
      if (kind !== 'not-found') return;
    }
    await onChange();
  };
  const close = () => setOpen(null);
  // A scan is shown at the top of the page, so that is where the eye and the keyboard go.
  const toScan = () => setOpen(null, () => { document.querySelector('main')?.focus({ preventScroll: true }); scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); });
  const adding = { logins, onKept: kept, onChange: () => void onChange(), onScan: toScan, onClose: close };
  return (
    <>
      {logins.length > 0 && (
        <ul className={s.list} aria-label="Saved logins">
          {logins.map((l) => (
            <LoginRow key={l.id} login={l} mayChange={mayChange} tried={tried[l.id]} onRemove={() => setOpen({ what: 'remove', login: l })} onAccept={() => setOpen({ what: 'accept', login: l })}
              onTest={() => { if (l.type === 'unifi') return tryOn(l, ''); setOpen({ what: 'try', login: l }); }} />
          ))}
        </ul>
      )}
      {!logins.length && !mayChange && <p className={s.none}>No logins are saved yet. An admin can add one.</p>}
      {mayChange && (logins.length
        ? <div className={s.buttons}><Button size="small" onClick={() => setOpen({ what: 'unifi' })}>Add a UniFi console</Button><Button size="small" onClick={() => setOpen({ what: 'snmp' })}>Add an SNMP login</Button></div>
        : <Choices onChoose={(what) => setOpen({ what })} />)}
      {logins.length > 0 && <p className={s.note}>Keys and passwords are never shown again once they’re saved. {mayChange ? 'To change one, remove it and add it again.' : 'An admin can add and remove logins.'}</p>}

      {open?.what === 'unifi' && <UniFiWindow {...adding} />}
      {open?.what === 'snmp' && <SnmpWindow {...adding} />}
      {open?.what === 'try' && <TryWindow login={open.login} tryOn={(address) => tryOn(open.login, address)} onClose={close} />}
      {open?.what === 'accept' && (
        <Confirm title="Accept the new certificate?" action="Accept it and try again" onYes={() => tryOn(open.login, '', true)} onClose={close}>
          The key for “{open.login.name}” then goes to whatever answers at {open.login.hint} now. Only do this if you know why the console has a new certificate, for example because it was reset or replaced.
        </Confirm>
      )}
      {open?.what === 'remove' && (
        <Confirm title={`Remove “${open.login.name}”?`} action="Remove the login" onYes={() => remove(open.login)} onClose={close}>
          {open.login.type === 'unifi'
            ? 'Farend forgets the key and stops asking that console. To use it again you would have to make a new key, because this one can’t be shown.'
            : 'Farend forgets it and stops using it on your switches. Nothing changes on the switches themselves.'}
          {!open.login.siteId && ' It’s for every site, so it goes from all of them.'}
        </Confirm>
      )}
    </>
  );
}

export function Trouble({ problem, onRetry }: { problem: BackendError; onRetry: () => void }) {
  return <div className={s.trouble} role="alert"><p>{problem.message}</p><Button size="small" onClick={onRetry}>Try again</Button></div>;
}
