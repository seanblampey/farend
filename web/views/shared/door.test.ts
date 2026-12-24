import { describe, expect, test, vi } from 'vitest';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { makeSite } from '../../../shared/make.ts';
import { trimForSharing } from '../../../server/trim.ts';
import type { Backend } from '../../app/backend.ts';
import { finds, isHere, openedWith, racksInOrder, searchHint, startAt, type Opened } from './door.ts';

const site = demoSite();
const live = demoLive('2026-12-01T02:00:00.000Z');
const opened = (): Opened => ({ site: structuredClone(site), live: structuredClone(live), share: { on: true, token: '', details: false, opens: 0, lastOpened: null } }) as unknown as Opened;

describe('which rack to open on', () => {
  test('the one the sign was for', () => expect(startAt(site, { type: 'rack', id: 'rack-pack' }, null)).toEqual({ rackId: 'rack-pack', signId: 'rack-pack', lost: false }));
  test('the first one, when the address names none', () => expect(startAt(site, null, null)).toEqual({ rackId: racksInOrder(site)[0].id, signId: null, lost: false }));
  test('the scanned one again after a reload with something else open', () => {
    expect(startAt(site, { type: 'device', id: 'till-2' }, 'rack-pack')).toMatchObject({ rackId: 'rack-main', signId: 'rack-pack' });
    expect(startAt(site, null, 'rack-pack').rackId).toBe('rack-pack');
  });
  test('says so when the rack on the sign has left the record, also after a reload', () => {
    expect(startAt(site, { type: 'rack', id: 'taken-out' }, null)).toMatchObject({ rackId: 'rack-main', signId: null, lost: true });
    expect(startAt(site, { type: 'rack', id: 'rack-main' }, 'taken-out', true)).toMatchObject({ rackId: 'rack-main', signId: null, lost: true });
    expect(startAt(makeSite({ name: 'Bare' }), null, 'taken-out').lost).toBe(false); // nothing to show in its place
  });
  test('a rack they only walked over to is not taken for the one they scanned', () => {
    expect(startAt(site, { type: 'rack', id: 'rack-main' }, 'rack-pack', true)).toEqual({ rackId: 'rack-main', signId: 'rack-pack', lost: false });
    expect(startAt(site, { type: 'rack', id: 'rack-pack' }, null, true)).toEqual({ rackId: 'rack-pack', signId: null, lost: false }); // a sign for the whole site
    expect(startAt(site, { type: 'rack', id: 'rack-main' }, 'rack-pack')).toMatchObject({ rackId: 'rack-main', signId: 'rack-main' }); // another sign, scanned later
  });
  test('none, when there are no racks', () => expect(startAt(makeSite({ name: 'Bare' }), { type: 'rack', id: 'rack-main' }, null)).toEqual({ rackId: null, signId: null, lost: false }));
});

test('knows what is still in the record', () => {
  expect(isHere(site, { type: 'port', deviceId: 'core', portId: 'lan-17' })).toBe(true);
  expect(isHere(site, { type: 'port', deviceId: 'core', portId: 'lan-900' })).toBe(false);
  expect(isHere(site, { type: 'device', id: 'gone' })).toBe(false);
  expect(isHere(site, { type: 'cable', id: 'gone' })).toBe(false);
});

test('suggests a search that finds something here', () => {
  expect(searchHint(site)).toBe('Try “Till 1” or “A-01”');
  expect(searchHint(makeSite({ name: 'Bare' }))).toBe('A name or a label');
});

describe('handing over what has been fetched', () => {
  const from = (answers: Opened[]) => { const ask = vi.fn(async () => answers.shift()!); return { ask, backend: { site: ask } as unknown as Backend }; };
  test('does not ask twice while the page is put together', async () => {
    const first = opened();
    const { ask, backend } = from([]);
    expect(await openedWith(backend, first, () => 0).site('x')).toBe(first);
    expect(ask).not.toHaveBeenCalled();
  });
  test('gives back the very same record when nothing has changed, so the rack is not built again', async () => {
    const first = opened();
    const { backend } = from([opened()]);
    let now = 0;
    const b = openedWith(backend, first, () => now);
    now = 60_000;
    const next = await b.site('x');
    expect(next.site).toBe(first.site);
    expect(next.live).toBe(first.live);
  });
  test('gives back only what is new', async () => {
    const first = opened();
    const later = opened();
    later.live.hosts[0].lastSeen = '2026-12-01T03:00:00.000Z';
    const { backend } = from([later]);
    let now = 0;
    const b = openedWith(backend, first, () => now);
    now = 60_000;
    const next = await b.site('x');
    expect(next.site).toBe(first.site);
    expect(next.live.hosts[0].lastSeen).toBe('2026-12-01T03:00:00.000Z');
  });
  test('passes on what went wrong', async () => {
    let now = 0;
    const b = openedWith({ site: async () => { throw new Error('gone'); } } as unknown as Backend, opened(), () => now);
    now = 60_000;
    await expect(b.site('x')).rejects.toThrow('gone');
  });
});

describe('searching', () => {
  const seen = trimForSharing(site, live, false);
  const titles = (q: string, s = seen) => finds(s.site, s.live, q, 24).map((h) => h.title);
  test('finds things by name and by label', () => {
    expect(titles('till 2')[0]).toBe('Till 2');
    expect(titles('A-17')[0]).toBe('A-17');
  });
  test('never says that a power socket is empty, because what it is on is running', () => {
    const unfed = trimForSharing({ ...site, cables: site.cables.filter((c) => c.kind !== 'power' || c.id === 'power-1') }, live, false);
    expect(titles('power', unfed)).toEqual(['Power strip', 'UPS TO STRIP']);
    expect(finds(unfed.site, unfed.live, 'core power', 24)).toMatchObject([{ title: 'Core switch power inlet', detail: 'Nothing recorded here' }]);
    expect(titles('power')[0]).toBe('Power strip');
    expect(titles('core power')).toEqual(['CORE POWER', 'Core switch power inlet']);
  });
  test('gives no more than was asked for, and never the site itself', () => {
    expect(finds(seen.site, seen.live, 'core', 5)).toHaveLength(5);
    expect(titles(site.name)).not.toContain(site.name);
  });
});
