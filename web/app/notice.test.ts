import { describe, expect, it, vi } from 'vitest';
import type { SiteEvent } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';
import { noticing } from './notice.ts';

/** A backend that answers `sites` the way a test wants, and lets it say what is on the news. */
function kit(answer: () => Promise<unknown> = () => Promise.resolve([])) {
  const asked: string[] = [];
  let tell: (e: SiteEvent) => void = () => {};
  const backend = {
    mode: 'server', name: 'mine',
    sites() { asked.push(`sites of ${this.name}`); return answer(); },
    state() { asked.push('state'); return answer(); },
    signIn() { asked.push('signIn'); return answer(); },
    signOut() { asked.push('signOut'); return answer(); },
    photoUrl: (id: string, photo: string) => `/${id}/${photo}`,
    listen(id: string, onEvent: (e: SiteEvent) => void, onLink?: (up: boolean) => void) { asked.push(`listen ${id}`); tell = onEvent; onLink?.(true); return () => { asked.push('stop'); }; },
  };
  const [onChange, onSignOut] = [vi.fn(), vi.fn()];
  return { backend: noticing(backend as unknown as Backend, { onChange, onSignOut }), asked, onChange, onSignOut, tell: (e: SiteEvent) => tell(e) };
}
const refuse = (kind: 'signed-out' | 'not-allowed' | 'not-found') => () => Promise.reject(new BackendError(kind, 'No'));

describe('noticing that what somebody may do has changed', () => {
  it.each(['signed-out', 'not-allowed'] as const)('from being refused as %s, which whoever asked still hears about', async (kind) => {
    const { backend, onChange } = kit(refuse(kind));
    await expect(backend.sites()).rejects.toMatchObject({ kind });
    expect(onChange).toHaveBeenCalledOnce();
  });
  it('not from any other trouble, or from an answer', async () => {
    const lost = kit(refuse('not-found'));
    await expect(lost.backend.sites()).rejects.toThrow('No');
    const fine = kit();
    await expect(fine.backend.sites()).resolves.toEqual([]);
    expect([lost.onChange, fine.onChange].map((f) => f.mock.calls.length)).toEqual([0, 0]);
  });
  it('not from asking who they are or from a wrong password, which would go round in circles', async () => {
    const { backend, onChange } = kit(refuse('signed-out'));
    await expect(backend.state()).rejects.toThrow();
    await expect(backend.signIn('', '')).rejects.toThrow();
    expect(onChange).not.toHaveBeenCalled();
  });
  it('from the news about a site, which goes on to the page without that', () => {
    const { backend, onChange, asked, tell } = kit();
    const [heard, links]: [SiteEvent[], boolean[]] = [[], []];
    const stop = backend.listen('s_1', (e) => heard.push(e), (up) => links.push(up));
    const ended: SiteEvent = { type: 'scan-ended', scanId: 'x', ok: true, message: '' };
    tell({ type: 'you' });
    tell(ended);
    stop();
    expect([onChange.mock.calls.length, heard, links, asked]).toEqual([1, [ended], [true], ['listen s_1', 'stop']]);
  });
  it('knows signing out from being put out', async () => {
    const { backend, onChange, onSignOut } = kit();
    await backend.signOut();
    expect([onSignOut.mock.calls.length, onChange.mock.calls.length]).toEqual([1, 0]);
  });
  it('leaves everything else as it was', () => {
    const { backend } = kit();
    expect([backend.mode, backend.photoUrl('a', 'b')]).toEqual(['server', '/a/b']);
  });
});
