import { expect, it } from 'vitest';
import type { Credential } from '../../../../shared/schema.ts';
import { loginsFor, whose } from './whose.ts';

const login = (id: string, siteId: string | null): Credential => ({ id, name: id, type: 'snmp-community', siteId, hint: '', createdAt: '2026-12-01T00:00:00.000Z', lastUsedAt: null });

it('offers a site its own logins and the ones for every site, and says which are which', () => {
  const here = loginsFor('brewery', [login('ours', 'brewery'), login('theirs', 'harbour'), login('shared', null)]);
  expect(here.map((c) => [c.id, whose(c)])).toEqual([['ours', 'only for this site'], ['shared', 'for every site']]);
});
