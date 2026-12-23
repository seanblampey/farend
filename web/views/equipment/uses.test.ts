import { describe, expect, it } from 'vitest';
import { emptyLive, makeDevice, makeSite } from '../../../shared/make.ts';
import type { SiteBundle } from '../../../shared/routes.ts';
import type { SiteCard } from '../../../shared/schema.ts';
import { toRead, usesOf } from './uses.ts';

const site = (id: string, types: string[]) => makeSite({ id, name: `Site ${id}`, devices: types.map((templateId, i) => makeDevice({ name: `D${i}`, templateId, kind: 'switch', place: { type: 'room', roomId: null, note: '' } as never })) });
const card = (id: string, devices: number, updatedAt = '2026-01-01T00:00:00.000Z'): SiteCard => ({ id, name: `Site ${id}`, code: '', address: '', updatedAt, racks: 0, devices, cables: 0, toCheck: 0, quiet: 0, lastScanAt: null });

function server(all: Record<string, string[]>) {
  const asked: string[] = [];
  let open = 0;
  let most = 0;
  return {
    asked, most: () => most,
    site: async (id: string): Promise<SiteBundle> => {
      asked.push(id);
      most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 1));
      open--;
      return { site: site(id, all[id]), live: emptyLive(id), share: { on: false, details: false, token: '' } as never };
    },
  };
}

describe('which sites use a type', () => {
  it('counts them, most first, and leaves out sites with none', async () => {
    const s = server({ a: ['x'], b: ['x', 'x', 'y'], c: ['y'] });
    expect(await usesOf(s, [card('a', 1), card('b', 3), card('c', 1)], 'x')).toEqual([{ siteId: 'b', name: 'Site b', n: 2 }, { siteId: 'a', name: 'Site a', n: 1 }]);
  });

  it('reads each site once, and again only after it has changed', async () => {
    const s = server({ a: ['x'], b: ['y'], empty: [] });
    const cards = [card('a', 1), card('b', 1), card('empty', 0)];
    expect(toRead(s, cards)).toBe(2); // an empty site cannot use anything
    await usesOf(s, cards, 'x');
    await usesOf(s, cards, 'y');
    expect(s.asked).toEqual(['a', 'b']);
    expect(toRead(s, cards)).toBe(0);
    await usesOf(s, [card('a', 1), card('b', 1, '2026-02-02T00:00:00.000Z')], 'x');
    expect(s.asked).toEqual(['a', 'b', 'b']);
  });

  it('does not ask for everything at once', async () => {
    const ids = Array.from({ length: 20 }, (_, i) => `s${i}`);
    const s = server(Object.fromEntries(ids.map((id) => [id, ['x']])));
    expect(await usesOf(s, ids.map((id) => card(id, 1)), 'x')).toHaveLength(20);
    expect(s.most()).toBeLessThanOrEqual(4);
  });
});
