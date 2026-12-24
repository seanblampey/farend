import { describe, expect, it } from 'vitest';
import { checkShape } from './checking.ts';
import { demoSite } from './demo/site.ts';
import { makeCable, makeDevice, portEnd } from './make.ts';
import { SiteFile } from './routes.ts';
import { NewCredential, Op, Ops, ScanRequest, Site } from './schema.ts';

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
  it('counts what is kept by id before it looks at any of it', () => {
    const many = (n: number, thing: unknown): object => Object.fromEntries(Array.from({ length: n }, (_, i) => [`x${i}`, thing]));
    const untouched = new Proxy({}, { get: () => { throw new Error('It looked at one'); } });
    const site = demoSite();
    const file = { farend: 1, exportedAt: site.createdAt, site, photos: {} };
    expect(why(Site, { ...site, templates: many(2001, untouched) })).toBe('A site can keep 2,000 types of equipment at most.');
    expect(why(Site, { ...site, devices: [{ ...site.devices[0], ports: many(2305, untouched) }] })).toBe('A device can have notes on 2,304 ports at most.');
    expect(why(SiteFile, { ...file, photos: many(5001, untouched) })).toBe('A site can hold 5,000 photos at most.');
    expect(() => why(Site, { ...site, templates: many(2000, untouched) })).toThrow('It looked at one');
    expect(why(SiteFile, { ...file, photos: many(5000, 'data:image/png;base64,') })).toBe('fine');
    expect(why(SiteFile, { ...file, photos: many(5000, 'x') })).toBe('“x0” isn’t written the right way.');
    expect(why(Site, { ...site, templates: undefined })).toBe('“templates” is missing.');
    expect(why(Site, { ...site, templates: [] })).toBe('“templates” isn’t something Farend can use.');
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
