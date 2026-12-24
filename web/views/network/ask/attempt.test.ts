import { describe, expect, it } from 'vitest';
import type { Credential, NewCredential } from '../../../../shared/schema.ts';
import { BackendError, type Backend } from '../../../app/backend.ts';
import { saveAndTry, takeBack, withLogin } from './attempt.ts';

const unifi = (p: Partial<Extract<NewCredential, { type: 'unifi' }>> = {}): NewCredential => ({ type: 'unifi', name: 'UniFi console', address: '192.0.2.1', apiKey: 'made-up-key-1', allowSelfSigned: true, ...p });
const community: NewCredential = { type: 'snmp-community', name: 'Switches', community: 'made-up' };

type Reply = { ok: boolean; message: string } | Error;
/** A pretend server that writes down what it was asked. */
function server(replies: Reply[] = [], o: { mode?: Backend['mode']; add?: Error; remove?: Error } = {}) {
  const saved = new Map<string, NewCredential>();
  const asked: string[] = [];
  let next = 1;
  const doors: Parameters<typeof saveAndTry>[0] = {
    mode: o.mode ?? 'server',
    addCredential: async (c) => {
      if (o.add) throw o.add;
      const id = `login_${next++}`;
      asked.push(`add ${id}`);
      saved.set(id, c);
      return { id, name: c.name, type: c.type, siteId: c.siteId ?? null, hint: '', createdAt: '2026-01-01T00:00:00.000Z', lastUsedAt: null } satisfies Credential;
    },
    removeCredential: async (id) => { asked.push(`remove ${id}`); if (o.remove) throw o.remove; saved.delete(id); },
    testCredential: async (id, address) => {
      asked.push(`try ${id}${address && ` on ${address}`}`);
      const r = replies.shift() ?? { ok: true, message: 'Connected.' };
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return { doors, saved, asked, o };
}
const NO = { ok: false, message: 'The console would not accept that key.' };
const OFFLINE = new BackendError('offline', 'Farend isn’t answering. Check that it is still running.');

describe('saving a login and trying it', () => {
  it('saves it, then says what the console said', async () => {
    const s = server([{ ok: true, message: 'Connected to Saltbush.' }]);
    expect(await saveAndTry(s.doors, unifi(), '', null)).toMatchObject({ outcome: 'works', message: 'Connected to Saltbush.', saved: { id: 'login_1' } });
    expect(s.asked).toEqual(['add login_1', 'try login_1']);
  });

  it('puts a corrected one in the place of the wrong one', async () => {
    const s = server([NO]);
    const first = await saveAndTry(s.doors, unifi(), '', null);
    expect(first).toMatchObject({ outcome: 'wrong', message: NO.message });
    const second = await saveAndTry(s.doors, unifi({ apiKey: 'made-up-key-2' }), '', first);
    expect(second).toMatchObject({ outcome: 'works', saved: { id: 'login_2' } });
    expect(s.asked).toEqual(['add login_1', 'try login_1', 'add login_2', 'remove login_1', 'try login_2']);
    expect([...s.saved.keys()]).toEqual(['login_2']);
  });

  it('only tries again when nothing was changed', async () => {
    const s = server([NO, NO]);
    await saveAndTry(s.doors, unifi(), '', await saveAndTry(s.doors, unifi(), '', null));
    expect(s.asked).toEqual(['add login_1', 'try login_1', 'try login_1']);
  });

  it('keeps hold of the earlier one when a corrected one can’t be saved', async () => {
    const s = server([NO]);
    const first = await saveAndTry(s.doors, unifi(), '', null);
    s.o.add = OFFLINE;
    const second = await saveAndTry(s.doors, unifi({ apiKey: 'made-up-key-2' }), '', first);
    expect(second).toEqual({ typed: first.typed, saved: first.saved, outcome: 'unsaved', message: OFFLINE.message });
    s.o.add = undefined;
    expect(await saveAndTry(s.doors, unifi({ apiKey: 'made-up-key-2' }), '', second)).toMatchObject({ outcome: 'works' });
    expect([...s.saved.keys()]).toEqual(['login_2']);
  });

  it('says why when nothing could be saved at all', async () => {
    const s = server([], { add: new BackendError('not-allowed', 'Only an admin can do that.') });
    expect(await saveAndTry(s.doors, unifi(), '', null)).toEqual({ typed: '', saved: null, outcome: 'unsaved', message: 'Only an admin can do that.' });
  });

  it('treats a refused or lost question as something to fix, with the login still saved', async () => {
    const s = server([new BackendError('bad-request', 'That address is out on the internet.'), OFFLINE]);
    const first = await saveAndTry(s.doors, unifi(), '', null);
    expect(first).toMatchObject({ outcome: 'wrong', message: 'That address is out on the internet.', saved: { id: 'login_1' } });
    expect(await saveAndTry(s.doors, unifi(), '', first)).toMatchObject({ outcome: 'wrong', message: OFFLINE.message });
  });

  it('tries a switch login on the switch that was chosen, or just saves it', async () => {
    const s = server();
    expect(await saveAndTry(s.doors, community, '10.20.0.2', null)).toMatchObject({ outcome: 'works' });
    expect(await saveAndTry(s.doors, community, '', null)).toMatchObject({ outcome: 'untried', message: '' });
    expect(s.asked).toEqual(['add login_1', 'try login_1 on 10.20.0.2', 'add login_2']);
  });

  it('doesn’t call a login wrong in the sample, where there is nothing to try it on', async () => {
    const s = server([{ ok: false, message: 'This is the sample.' }], { mode: 'sample' });
    expect(await saveAndTry(s.doors, unifi(), '', null)).toMatchObject({ outcome: 'untried', message: 'This is the sample.' });
  });
});

describe('taking one back', () => {
  it('removes what was saved, and nothing when nothing was', async () => {
    const s = server([NO]);
    expect(await takeBack(s.doors, null)).toBe('');
    expect(await takeBack(s.doors, await saveAndTry(s.doors, unifi(), '', null))).toBe('');
    expect(s.saved.size).toBe(0);
  });
  it('says so when it is still there', async () => {
    const s = server([NO], { remove: OFFLINE });
    const a = await saveAndTry(s.doors, unifi(), '', null);
    expect(await takeBack(s.doors, a)).toMatch(/“UniFi console” didn’t work but is still saved/);
    s.o.remove = new BackendError('not-found', 'That saved login has already been removed.');
    expect(await takeBack(s.doors, a)).toBe('');
  });
});

it('adds a login to the last scan’s choices and drops the ones that are gone', () => {
  const known = ['a', 'b', 'c'].map((id) => ({ id }) as Credential);
  const request = { targets: ['10.20.0.0/24'], speed: 'gentle' as const, services: false, credentialIds: ['gone', 'a'] };
  expect(withLogin(request, 'c', known)).toEqual({ ...request, credentialIds: ['a', 'c'] });
  expect(withLogin({ ...request, credentialIds: ['c', 'a'] }, 'c', known).credentialIds).toEqual(['a', 'c']);
});
