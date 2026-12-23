import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIBRARY } from '../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../shared/make.ts';
import type { Template } from '../shared/schema.ts';
import { startKit, type Answer, type Kit } from './testkit.ts';

let kit: Kit;
beforeEach(async () => { kit = await startKit(); });
afterEach(() => kit.close());

describe('settings', () => {
  const save = async (publicUrl: string): Promise<[number, string]> => { const r = await kit.admin.call('saveSettings', {}, { body: { publicUrl } }); return [r.status, r.status === 200 ? r.body.publicUrl : r.body.message]; };
  it('keep the address other people use, tidied up', async () => {
    expect(await save('https://farend.example/')).toEqual([200, 'https://farend.example']);
    expect(await save('https://someone:secret@farend.example/closet/?x=1#y')).toEqual([200, 'https://farend.example/closet']);
    await kit.restart();
    expect((await kit.viewer.call('state')).body.settings).toEqual({ publicUrl: 'https://farend.example/closet' });
    expect(await save('')).toEqual([200, '']);
  });
  it('take only web addresses', async () => {
    for (const bad of ['javascript:alert(1)', 'ftp://x', 'farend.example', 'http://']) expect((await save(bad))[0]).toBe(400);
  });
});

describe('equipment people have made', () => {
  const mine = makeTemplate({ id: 'my-switch', maker: 'Home made', model: 'Odd switch', kind: 'switch', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 5 })] });
  const put = (t: Template, id = t.id): Promise<Answer> => kit.editor.call('saveEquipment', { id }, { body: t });
  it('is saved, changed and removed', async () => {
    expect((await put(mine)).body).toEqual({ ...mine, custom: true });
    await put({ ...mine, model: 'Better switch' });
    await kit.restart();
    expect((await kit.viewer.call('equipment')).body.map((t: Template) => t.model)).toEqual(['Better switch']);
    expect((await kit.editor.call('removeEquipment', { id: mine.id })).body).toEqual({ ok: true });
    expect((await kit.editor.call('removeEquipment', { id: mine.id })).status).toBe(404);
  });
  it('can’t stand in for something else', async () => {
    expect((await put(mine, 'other-id')).status).toBe(400);
    expect((await put({ ...mine, id: LIBRARY[0].id })).body).toEqual({ error: 'exists', message: 'That is one of Farend’s own equipment types. Save yours under a new name.' });
    expect((await put({ ...mine, id: 'constructor' })).status).toBe(404); // not a name anything can have
  });
});

describe('networks', () => {
  it('lists the ones this computer is on, for people who can scan', async () => {
    kit.scanner.networks = [{ adapter: 'eth0', ip: '10.20.0.5', cidr: '10.20.0.0/24', gateway: '10.20.0.1', size: 254, type: 'wired', suggested: true }];
    expect((await kit.editor.call('networks')).body).toEqual(kit.scanner.networks);
  });
});
