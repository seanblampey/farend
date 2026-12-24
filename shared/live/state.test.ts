import { describe, expect, it } from 'vitest';
import type { Cable, Device, Host, SeenLink, Site, SiteLive, SwitchPort } from '../schema.ts';
import { freePorts, portLive, portsInUse, spareOn, spareWords } from './state.ts';
import { switchFor } from './switches.ts';
import { CORE, CORE_HOST, cord, device, host, live, mac, port, seenLink, siteOf, view } from './test-kit.ts';

type Bench = { devices?: Device[]; cables?: Cable[]; hosts?: Host[]; ports: SwitchPort[]; links?: SeenLink[]; core?: Partial<Device>; coreHost?: Partial<Host> };
/** The core switch, what the record has plugged into it, and what it says about its ports. */
function bench({ devices = [], cables = [], hosts = [], ports, links = [], core = {}, coreHost = {} }: Bench): { site: Site; now: SiteLive; at: (deviceId: string, portId: string) => ReturnType<typeof portLive> } {
  const site = siteOf([{ ...CORE, ...core }, ...devices], { cables });
  const now = live({ hosts: [{ ...CORE_HOST, ...coreHost }, ...hosts], switches: [view(CORE_HOST.key, ports)], links });
  return { site, now, at: (deviceId, portId) => portLive(site, now, deviceId, portId) };
}
const key = (n: number): string => mac(n).replaceAll(':', '-');

describe('finding what a recorded switch says', () => {
  it('goes through its matched host, and copes with switches nobody has recorded', () => {
    const { site, now } = bench({ ports: [port(1)] });
    expect(switchFor(site, now, 'sw')?.ports).toHaveLength(1);
    expect(switchFor(site, now, 'nobody')).toBeNull();
    expect(switchFor(siteOf([]), now, 'sw')).toBeNull();
    expect(switchFor(site, { ...now, hosts: [] }, 'sw')).toBeNull();
  });
  it('keeps the fuller answer when a switch was asked in two ways', () => {
    const { site, now } = bench({ ports: [port(1)] });
    const both = { ...now, switches: [...now.switches, view(CORE_HOST.key, [port(1), port(2)], { source: 'unifi' as const })] };
    expect(switchFor(site, both, 'sw')?.source).toBe('unifi');
  });
});

describe('what a port is doing', () => {
  it('is up, down, off or unknown', () => {
    const { at } = bench({ ports: [port(1, { up: true }), port(2), port(3, { enabled: false }), port(4)], core: { ports: { 'lan-4': { label: '', vlan: '', note: '', off: true }, 'lan-9': { label: '', vlan: '', note: '', off: true } } } });
    expect(['lan-1', 'lan-2', 'lan-3', 'lan-4', 'lan-5', 'lan-9', 'no-such'].map((p) => at('sw', p).state)).toEqual(['up', 'down', 'off', 'off', 'unknown', 'off', 'unknown']);
    expect(at('nobody', 'lan-1')).toEqual({ state: 'unknown', slow: false, powering: false, port: null, from: null, seen: [], link: null });
    expect(at('sw', 'lan-1').port?.index).toBe(1);
    expect(at('sw', 'lan-1').from).toEqual({ deviceId: 'sw', portId: 'lan-1' });
  });
  it('does not trust what a switch said before it went quiet', () => {
    const { at, site, now } = bench({ ports: [port(1, { up: true })], coreHost: { online: false } });
    expect(at('sw', 'lan-1').state).toBe('unknown');
    expect(switchFor(site, now, 'sw')).not.toBeNull(); // its serial and model are still worth having
  });
  it('says when it is powering something, but not that the far end is', () => {
    const { at } = bench({
      devices: [device('panel', 'patch-panel'), device('ap', 'access-point')], cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'ap/lan-1')],
      ports: [port(1, { up: true, watts: 11.4 }), port(2, { up: true, watts: 0 })],
    });
    expect([at('sw', 'lan-1').powering, at('panel', 'p-1').powering, at('ap', 'lan-1').powering, at('sw', 'lan-2').powering]).toEqual([true, true, false, false]);
  });
  it('knows a port is powering something when the switch will not say how much', () => {
    const { at } = bench({ ports: [port(1, { up: true, poe: 'at', watts: null }), port(2, { up: true, poe: 'at', watts: 0 }), port(3, { up: true })] });
    expect(['lan-1', 'lan-2', 'lan-3'].map((p) => at('sw', p).powering)).toEqual([true, false, false]);
  });
  it('lights the patch panel jack and the device on the far end of the same run', () => {
    const { at } = bench({
      devices: [device('a', 'patch-panel'), device('b', 'patch-panel'), device('till', 'till')],
      cables: [cord('sw/lan-7', 'a/p-3'), cord('a/p-3/back', 'b/p-9/back'), cord('b/p-9', 'till/lan-1'), cord('sw/lan-8', 'a/p-4')],
      ports: [port(7, { up: true }), port(8)],
    });
    for (const [d, p] of [['a', 'p-3'], ['b', 'p-9'], ['till', 'lan-1']]) expect([at(d, p).state, at(d, p).port?.number], d).toEqual(['up', 7]);
    expect(at('a', 'p-4').state).toBe('down');
    expect(at('a', 'p-5').state).toBe('unknown');
  });
  it('uses each switch’s own word when both ends are switches', () => {
    const far = host({ mac: mac(201), kind: 'switch' });
    const site = siteOf([CORE, device('sw2', 'switch', { mac: mac(201) }), device('panel', 'patch-panel')], { cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'sw2/lan-9')] });
    const now = live({ hosts: [CORE_HOST, far], switches: [view(CORE_HOST.key, [port(1)]), view(far.key, [port(9, { up: true })])] });
    expect([portLive(site, now, 'sw', 'lan-1').state, portLive(site, now, 'sw2', 'lan-9').state, portLive(site, now, 'panel', 'p-1').state]).toEqual(['down', 'up', 'up']);
  });
  it('reports the port a device is really on when someone has moved its lead', () => {
    const { at } = bench({
      devices: [device('printer', 'printer', { mac: mac(1) })], cables: [cord('sw/lan-6', 'printer/lan-1')], hosts: [host({ mac: mac(1) })],
      ports: [port(6), port(7, { up: true, macs: [mac(1)] })],
    });
    expect([at('printer', 'lan-1').state, at('printer', 'lan-1').port?.number, at('sw', 'lan-6').state]).toEqual(['up', 7, 'down']);
  });
  it('lists what the switch can see there, the far end first', () => {
    const [phone, pc, gone] = [host({ mac: mac(1), kind: 'phone' }), host({ mac: mac(2) }), host({ mac: mac(3), online: false })];
    const { at } = bench({
      hosts: [pc, phone, gone], links: [seenLink(CORE_HOST.key, 1, pc.key, { confidence: 'guess' }), seenLink(CORE_HOST.key, 1, phone.key, { confidence: 'certain' })],
      ports: [port(1, { up: true, macs: [mac(3), mac(2), mac(1), mac(99)] }), port(2, { up: true, macs: [mac(3), mac(2)] }),
        port(3, { up: true, macs: [mac(2), mac(1)], neighbour: { source: 'lldp', name: 'phone', port: '', mac: mac(1), ip: '', about: '' } })],
    });
    expect(at('sw', 'lan-1').seen.map((h) => h.key)).toEqual([phone.key, pc.key, gone.key]);
    expect(at('sw', 'lan-1').link?.hostKey).toBe(phone.key);
    expect(at('sw', 'lan-2').seen.map((h) => h.key)).toEqual([pc.key, gone.key]);
    expect(at('sw', 'lan-3').seen.map((h) => h.key)).toEqual([phone.key, pc.key]);
  });
});

describe('spotting a slow link', () => {
  const slow = (p: Partial<Bench>, speed: number, more: Partial<SwitchPort> = {}, portId = 'lan-1'): boolean =>
    bench({ ...p, ports: [port(1, { up: true, speed, ...more })] }).at('sw', portId).slow;

  it('knows a camera with a 100 Mb port is as quick as it gets, and a till at 100 Mb is not', () => {
    expect(slow({ devices: [device('cam', 'camera')], cables: [cord('sw/lan-1', 'cam/lan-1')] }, 100)).toBe(false);
    expect(slow({ devices: [device('cam', 'camera')], cables: [cord('sw/lan-1', 'cam/lan-1')] }, 10)).toBe(true);
    expect(slow({ devices: [device('till', 'till')], cables: [cord('sw/lan-1', 'till/lan-1')] }, 100)).toBe(true);
    expect(slow({ devices: [device('till', 'till')], cables: [cord('sw/lan-1', 'till/lan-1')] }, 1000)).toBe(false);
  });
  it('goes by the port alone when the far end is not known', () => {
    expect([slow({}, 100), slow({}, 1000), slow({}, 100, { maxSpeed: 100 }), slow({}, 100, { maxSpeed: null })]).toEqual([true, false, false, true]);
    expect(slow({ cables: [cord('sw/lan-1', 'Wall jack behind the bar')] }, 100)).toBe(true);
  });
  it('never calls a port slow when it is down or will not say how fast it is', () => {
    expect([slow({}, 100, { up: false }), slow({}, 0), slow({}, 100, { speed: null })]).toEqual([false, false, false]);
  });
  it('believes the switch over the model when they disagree on how quick a port is', () => {
    expect(slow({}, 1000, { maxSpeed: 2500 })).toBe(true);
  });
  it('goes by what is really there when that is not what is recorded', () => {
    const camera = { devices: [device('till', 'till', { mac: mac(1) }), device('cam', 'camera', { mac: mac(2) })], hosts: [host({ mac: mac(1) }), host({ mac: mac(2) })], cables: [cord('sw/lan-1', 'till/lan-1')] };
    expect(slow(camera, 100, { macs: [mac(2)] })).toBe(false);
    expect(slow(camera, 100, { macs: [mac(1)] })).toBe(true);
    // Not in the record at all: a camera is usually 100 Mb, and something nameless could be anything.
    expect(slow({ hosts: [host({ mac: mac(3), kind: 'camera' })] }, 100, { macs: [mac(3)] })).toBe(false);
    expect(slow({ hosts: [host({ mac: mac(3) })] }, 100, { macs: [mac(3)] })).toBe(true);
    // A recorded camera whose address nobody wrote down is still that camera.
    expect(slow({ devices: [device('cam', 'camera')], cables: [cord('sw/lan-1', 'cam/lan-1')], hosts: [host({ mac: mac(3), kind: 'computer' })] }, 100, { macs: [mac(3)] })).toBe(false);
  });
  it('is not fooled by a computer plugged in behind a phone', () => {
    const desk = { devices: [device('phone', 'phone'), device('pc', 'computer', { mac: mac(2) })], cables: [cord('sw/lan-1', 'phone/lan-1'), cord('phone/pc-1', 'pc/lan-1')], hosts: [host({ mac: mac(2) })] };
    expect(slow(desk, 1000, { macs: [mac(2)] })).toBe(false);
    expect(slow(desk, 100, { macs: [mac(2)] })).toBe(true);
  });
  it('shows on every jack along the run', () => {
    const { at } = bench({ devices: [device('panel', 'patch-panel'), device('till', 'till')], cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'till/lan-1')], ports: [port(1, { up: true, speed: 100 })] });
    expect([at('sw', 'lan-1').slow, at('panel', 'p-1').slow, at('till', 'lan-1').slow]).toEqual([true, true, true]);
  });
});

describe('ports somebody could use', () => {
  const small = { templateId: 'gen-switch-8' };
  const free = ({ site, now }: ReturnType<typeof bench>): string[] => freePorts(site, now, site.devices[0]).map((p) => p.id);
  it('leaves out ports with a cable in the record, a link, or turned off', () => {
    const off = { label: '', vlan: '', note: '', off: true };
    const b = bench({ core: { ...small, ports: { 'lan-4': off } }, cables: [cord('sw/lan-1', 'Till 9')], ports: [port(1), port(2, { up: true }), port(3, { enabled: false }), port(4), port(5)] });
    expect(free(b)).toEqual(['lan-5', 'lan-6', 'lan-7', 'lan-8']);
  });
  it('counts plug-in ports only on gear that has nothing else', () => {
    const b = bench({ ports: [] });
    expect(free(b)).toHaveLength(48);
    const fibre = siteOf([device('agg', 'switch', { templateId: 'only-sfp' })]);
    const template = { ...fibre.templates['gen-switch-8'], id: 'only-sfp', groups: [{ ...fibre.templates['gen-switch-8'].groups[0], id: 'sfp', kind: 'sfp' as const, count: 4 }] };
    expect(freePorts({ ...fibre, templates: { ...fibre.templates, 'only-sfp': template } }, live({}), fibre.devices[0])).toHaveLength(4);
  });
  it('counts a patch panel jack as used whichever side the cable is on', () => {
    const { site, now } = bench({ devices: [device('panel', 'patch-panel')], cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-2/back', 'Shed')], ports: [] });
    expect(freePorts(site, now, site.devices[1]).map((p) => p.id).slice(0, 2)).toEqual(['p-3', 'p-4']);
  });
  it.each<[Partial<Device>, Cable[], string]>([
    [{}, [], '48 free ports, all with PoE, and 4 free SFP slots'],
    [{ templateId: 'gen-switch-24' }, [cord('sw/sfp-1', 'Shed')], '24 free ports and 3 free SFP slots'],
    [{ templateId: 'gen-switch-24' }, [cord('sw/sfp-1', 'Shed'), cord('sw/sfp-2', 'Yard'), cord('sw/sfp-3', 'Gate')], '24 free ports and 1 free SFP slot'],
    [{ templateId: 'gen-switch-8-poe' }, [], '9 free ports, 8 with PoE'],
    [{ templateId: 'gen-ap' }, [], '1 free port, with PoE'],
    [{ templateId: 'gen-computer' }, [], '1 free port'],
    [{ templateId: 'gen-computer' }, [cord('sw/lan-1', 'Shed')], ''],
    [{ templateId: 'gen-modem-fiber' }, [], '4 free ports and 1 free fibre port'],
  ])('says so in a few words: %o', (core, cables, said) => {
    const { site, now } = bench({ core, cables, ports: [] });
    expect(spareWords(spareOn(site, now, site.devices[0]))).toBe(said);
  });
});

describe('how many ports are in use', () => {
  const told = ({ site, now }: ReturnType<typeof bench>, i = 0): string => { const { used, all } = portsInUse(site, now, site.devices[i]); return `${used.map((p) => p.id).join(' ')} of ${all.length}`; };
  it('counts a cable in the record, and a link nobody has recorded, but not a port turned off', () => {
    const b = bench({ core: { templateId: 'gen-switch-8' }, cables: [cord('sw/lan-1', 'Till 9')], ports: [port(1), port(2, { up: true }), port(3, { enabled: false }), port(4)] });
    expect(told(b)).toBe('lan-1 lan-2 of 8');
  });
  it('leaves out USB and the port for managing it until something is plugged in there', () => {
    const server = (...cables: Cable[]) => bench({ core: { templateId: 'gen-server-1u', kind: 'server' }, cables, ports: [] });
    expect(told(server(cord('sw/nic-1', 'Shed')))).toBe('nic-1 of 4');
    expect(told(server(cord('sw/nic-1', 'Shed'), cord('sw/usb-1', 'Battery backup'), cord('sw/mgmt-1', 'Yard')))).toBe('usb-1 nic-1 mgmt-1 of 6');
  });
  it('counts the only port there is, whatever it is for, and never power', () => {
    expect(told(bench({ core: { templateId: 'gen-ups-2u', kind: 'ups' }, cables: [cord('sw/net-1', 'Shed'), cord('sw/out-1', 'Core')], ports: [] }))).toBe('net-1 of 1');
  });
  it('counts a patch panel jack once, whichever side the cable is on', () => {
    expect(told(bench({ devices: [device('panel', 'patch-panel')], cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'Shed'), cord('panel/p-2/back', 'Yard')], ports: [] }), 1)).toMatch(/^p-1 p-2 of \d+$/);
  });
  it('adds up with the free ones', () => {
    const b = bench({ core: { templateId: 'gen-switch-24' }, cables: [cord('sw/lan-1', 'Till 9'), cord('sw/sfp-1', 'Shed')], ports: [port(2, { up: true })] });
    const { used, all } = portsInUse(b.site, b.now, b.site.devices[0]);
    const { ports, slots } = spareOn(b.site, b.now, b.site.devices[0]);
    expect(used.length + ports.length + slots.length).toBe(all.length);
  });
});
