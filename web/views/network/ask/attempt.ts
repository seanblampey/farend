// Saves a login and tries it straight away. The server can only try one it has saved, so tidying up after a wrong one happens here.
import type { Credential, NewCredential, ScanRequest } from '../../../../shared/schema.ts';
import type { Backend } from '../../../app/backend.ts';
import { asBackendError } from '../../../app/session.tsx';

type Doors = Pick<Backend, 'mode' | 'addCredential' | 'removeCredential' | 'testCredential'>;

export type Attempt = {
  /** What was typed for the login that is saved now, to tell whether anything has been changed since. */
  typed: string;
  /** What is on the server now, or null when nothing is. */
  saved: Credential | null;
  /** 'works': it answered. 'wrong': it is saved, and something needs fixing. 'untried': saved, with nothing to try it on. 'unsaved': it got no further than us. */
  outcome: 'works' | 'wrong' | 'untried' | 'unsaved';
  message: string;
};

/** `on` is a switch to try it on; '' for a console, which has its own address. `before` is the last attempt from the same window. */
export async function saveAndTry(b: Doors, login: NewCredential, on: string, before: Attempt | null): Promise<Attempt> {
  const typed = JSON.stringify(login);
  let saved = before?.saved ?? null;
  if (!saved || before?.typed !== typed) {
    let fresh: Credential;
    try { fresh = await b.addCredential(login); } catch (e) { return { typed: before?.typed ?? '', saved, outcome: 'unsaved', message: asBackendError(e).message }; }
    if (saved) await b.removeCredential(saved.id).catch(() => {}); // the new one takes its place
    saved = fresh;
  }
  const done = (outcome: Attempt['outcome'], message: string): Attempt => ({ typed, saved, outcome, message });
  if (login.type !== 'unifi' && !on) return done('untried', '');
  try {
    const { ok, message } = await b.testCredential(saved.id, on);
    // The sample has no network, so a login that didn't answer there isn't a wrong one.
    return done(ok ? 'works' : b.mode === 'sample' ? 'untried' : 'wrong', message);
  } catch (e) { return done('wrong', asBackendError(e).message); }
}

/** Takes back a login that was only saved to be tried. Says so when it couldn't be, because then it is still in the list. */
export async function takeBack(b: Doors, attempt: Attempt | null): Promise<string> {
  if (!attempt?.saved) return '';
  try { await b.removeCredential(attempt.saved.id); return ''; } catch (e) {
    const { kind } = asBackendError(e);
    return kind === 'not-found' ? '' : `“${attempt.saved.name}” didn’t work but is still saved, because Farend couldn’t be reached to remove it.`;
  }
}

/** The last scan's choices with one more login, leaving out any that have since been removed: the server refuses those. */
export function withLogin(request: ScanRequest, id: string, known: Credential[]): ScanRequest {
  const still = request.credentialIds.filter((x) => x !== id && known.some((c) => c.id === x));
  return { ...request, credentialIds: [...still, id].slice(-32) };
}

/** The saved logins as they are this moment, because someone else may have changed them since this page asked. Without an answer, what we knew. */
export const loginsNow = (b: Pick<Backend, 'credentials'>, known: Credential[]): Promise<Credential[]> => b.credentials().catch(() => known);
