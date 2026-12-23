import { describe, expect, it } from 'vitest';
import { checkShape } from './checking.ts';
import { makeCable, makeDevice, portEnd } from './make.ts';
import { NewCredential, Op, Ops, ScanRequest } from './schema.ts';

const why = (shape: Parameters<typeof checkShape>[0], value: unknown): string => { const c = checkShape(shape, value); return c.ok ? 'fine' : c.message; };
const device = (patch: object): unknown => ({ op: 'device.update', id: 'd1', patch });
const cable = (patch: object): unknown => ({ op: 'cable.update', id: 'c1', patch });

describe('what is wrong, in words for the person who typed it', () => {
  it('names the box', () => {
    for (const [op, words] of [
      [device({ name: ' ' }), 'Give it a name.'],
      [device({ ip: '10.20.0' }), 'The IP address isn’t written the right way.'],
      [device({ mac: 'zz' }), 'Use a hardware address like 00:00:5e:00:53:1b.'],
      [device({ notes: 'x'.repeat(5000) }), 'The note is too long. The most is 4,000 characters.'],
      [device({ flag: 'x'.repeat(200) }), 'The reason it is flagged is too long. The most is 160 characters.'],
      [device({ place: { type: 'rack', rackId: 'r1', u: 0, side: 'front', offset: 0 } }), 'The rack unit has to be 1 or more.'],
      [device({ kind: 'toaster' }), '“kind” isn’t one of the choices.'],
      [device({ colour: 'red' }), 'Farend doesn’t know what “colour” means here.'],
      [cable({ meters: 200_000 }), 'The length has to be 100,000 or less.'],
      [cable({ meters: 'long' }), 'The length isn’t something Farend can use.'],
    ] as [unknown, string][]) expect(why(Op, op)).toBe(words);
  });
  it('tells empty from too short', () => {
    const unifi = { type: 'unifi', name: 'Console', address: '10.20.0.1', allowSelfSigned: true };
    expect(why(NewCredential, { ...unifi, apiKey: '' })).toBe('The API key is missing.');
    expect(why(NewCredential, { ...unifi, apiKey: '  ' })).toBe('The API key is missing.');
    expect(why(NewCredential, { ...unifi, apiKey: 'abc' })).toBe('The API key is too short. It needs at least 8 characters.');
    expect(why(NewCredential, unifi)).toBe('The API key is missing.');
  });
  it('asks for a network when none is chosen', () => {
    expect(why(ScanRequest, { targets: [], speed: 'normal', services: true, credentialIds: [] })).toBe('Choose a network to scan.');
  });
  it('has something to say about nothing at all', () => {
    expect(why(Op, undefined)).toMatch(/^That .+\.$/);
    expect(why(Ops, 'what')).toBe('That isn’t something Farend can use.');
  });
});

describe('lists of changes', () => {
  const fine = { op: 'device.add', device: makeDevice({ id: 'd1', name: 'Till', templateId: 'till', kind: 'till', place: { type: 'room', roomId: null, spot: '' } }) };
  it('says which one is wrong, however they were wrapped', () => {
    expect(checkShape(Ops, [fine, device({ name: '' })])).toMatchObject({ ok: false, index: 1 });
    expect(checkShape(ScanRequest, { targets: [''], speed: 'normal', services: true, credentialIds: [] })).toMatchObject({ ok: false, index: undefined });
  });
  it('hands back what fits, tidied', () => {
    const lead = { op: 'cable.add', cable: { ...makeCable({ a: portEnd('d1', 'lan-1'), b: portEnd('d2', 'lan-1') }), label: ' A-01 ' } };
    expect(checkShape(Ops, [fine, lead])).toMatchObject({ ok: true, value: [{ op: 'device.add' }, { cable: { label: 'A-01' } }] });
  });
});
