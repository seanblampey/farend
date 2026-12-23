import { describe, expect, it } from 'vitest';
import type { Cable, Device, Host, Site, SiteLive, SwitchPort } from '../../schema.ts';
import { CORE, CORE_HOST, cord, device, host, hostsFor, keyOf, live, mac, port, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';
import { factsFor } from './facts.ts';
import { slowFindings } from './slow.ts';

const find = (site: Site, p: Partial<SiteLive>): Suggestion[] => slowFindings(factsFor(site, live({ hosts: hostsFor(site), ...p })));
/** One device on core switch port 1, linked at this speed. */
function onPort1(d: Partial<Device> & { kind: Device['kind'] }, speed: number, p: { cable?: Partial<Cable>; port?: Partial<SwitchPort>; host?: Partial<Host> | null; site?: Partial<Site> } = {}): Suggestion[] {
  const thing = device('it', d.kind, { name: 'It', mac: mac(1), ...d });
  const site = siteOf([CORE, thing], { cables: [cord('sw/lan-1', 'it/lan-1', p.cable)], ...p.site });
  return find(site, { hosts: [CORE_HOST, ...(p.host === null ? [] : [host({ mac: mac(1), kind: d.kind, ...p.host })])], switches: [view(CORE_HOST.key, [port(1, { up: true, macs: [mac(1)], speed, ...p.port })])] });
}

describe('cables that link up slower than they should', () => {
  it('says so when both ends can do better, and what to try', () => {
    const [s, ...more] = onPort1({ kind: 'till', name: 'Till 3' }, 100, { port: { errors: 1284 } });
    expect(more).toEqual([]);
    expect(s).toMatchObject({
      id: 'slow-link:sw:lan-1:it', kind: 'slow-link', title: 'Till 3 is linked at only 100 Mb', confidence: 'likely', tone: 'look', ops: [], action: '', about: { type: 'port', deviceId: 'sw', portId: 'lan-1' },
      detail: 'Both it and Core switch port 1 can do 1 Gb. Usually that means one of the eight wires is not making contact. Try another lead first, then look at the plugs and the wall socket.',
      because: ['Core switch port 1 is linked at 100 Mb', 'The switch has counted 1,284 errors on that port'],
    });
  });
  it('is content with something as quick as it gets', () => {
    expect([onPort1({ kind: 'camera' }, 100), onPort1({ kind: 'till' }, 1000), onPort1({ kind: 'till' }, 100, { port: { up: false } }), onPort1({ kind: 'till' }, 100, { port: { maxSpeed: 100 } })]).toEqual([[], [], [], []]);
  });
  it('does not take the everyday drawing of a printer or a television as proof', () => {
    expect([onPort1({ kind: 'printer' }, 100), onPort1({ kind: 'tv' }, 100)]).toEqual([[], []]);
    const templates = siteOf([]).templates;
    const known = { templates: { ...templates, 'gen-printer': { ...templates['gen-printer'], maker: 'Sample Print', model: 'P-9' } } };
    expect(onPort1({ kind: 'printer' }, 100, { site: known })[0]).toMatchObject({ kind: 'slow-link', confidence: 'certain' });
  });
  it('goes by the speed written down for the cable', () => {
    const [s] = onPort1({ kind: 'printer' }, 100, { cable: { speed: 1000 } });
    expect(s).toMatchObject({ confidence: 'certain', because: ['Core switch port 1 is linked at 100 Mb', 'The record has this cable down as 1 Gb'] });
  });
  it('leaves things that are asleep, silent or hidden alone', () => {
    expect(onPort1({ kind: 'computer' }, 10, { host: { online: false } })).toEqual([]);
    expect(onPort1({ kind: 'computer', mac: '' }, 10, { host: null, port: { macs: [] } })).toEqual([]); // it may well be asleep
    expect(onPort1({ kind: 'till', mac: '' }, 100, { host: null, port: { macs: [] } })).toHaveLength(1);
  });
  it('says something else about slow links that are not down to a broken wire', () => {
    const quick = { port: { maxSpeed: 10000 } };
    const nas = siteOf([CORE, device('files', 'storage', { name: 'File store', mac: mac(1), templateId: 'fast' })], { cables: [cord('sw/lan-1', 'files/lan-1')] });
    const t = nas.templates['gen-storage'];
    const site = { ...nas, templates: { ...nas.templates, fast: { ...t, id: 'fast', maker: 'Sample Stores', model: 'S-2', groups: t.groups.map((g) => ({ ...g, speed: 10000 })) } } };
    const [s] = find(site, { switches: [view(CORE_HOST.key, [port(1, { up: true, macs: [mac(1)], speed: 1000, ...quick.port })])] });
    expect(s).toMatchObject({ title: 'File store is linked at only 1 Gb', detail: 'Both it and Core switch port 1 can do 10 Gb. Usually that is a tired cable, or a setting on one end. Try another lead first.' });
  });
  it('takes a slower module in a fast socket as somebody’s choice, unless the record says otherwise', () => {
    const uplink = (p: Partial<Cable>): Suggestion[] => {
      const site = siteOf([CORE, device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-24-poe', mac: mac(201) })], { cables: [cord('sw/sfp-1', 'shed/sfp-1', p)] });
      const end = (n: number, from: number) => port(n, { kind: 'sfp', number: n, up: true, speed: 1000, maxSpeed: 10000, macs: [mac(from)] });
      return find(site, { switches: [view(CORE_HOST.key, [end(49, 201)]), view(keyOf(mac(201)), [end(25, 200)])] });
    };
    expect(uplink({})).toEqual([]);
    const found = uplink({ speed: 10000 });
    expect(found).toHaveLength(1); // both switches can see it, but it is one cable
    expect(found[0].detail).toContain('Check that the modules in both ends are the faster kind.');
  });
  it('finds what is on the end of a run through a patch panel', () => {
    const site = siteOf([CORE, device('panel', 'patch-panel'), device('till', 'till', { name: 'Till 3', mac: mac(1) })], { cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'till/lan-1')] });
    expect(find(site, { switches: [view(CORE_HOST.key, [port(1, { up: true, speed: 100, macs: [mac(1)] })])] })[0].title).toBe('Till 3 is linked at only 100 Mb');
  });
});
