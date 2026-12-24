import { describe, expect, it } from 'vitest';
import { GENERIC } from '../../library/generic.ts';
import type { Device, Host, Op, Site, SiteLive } from '../../schema.ts';
import { CORE, CORE_HOST, cord, device, host, keyOf, live, mac, port, sayYes, seenLink, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';
import { factsFor } from './facts.ts';
import { newDeviceFindings } from './new-devices.ts';

const HUB = host({ mac: mac(60), ips: ['10.20.0.60'], name: 'barrel-hub.sbc.local', kind: 'sensor', maker: 'Sample Sensors', because: ['It offers a sensor feed', 'Its page is called Barrel hub', 'Its maker makes sensors', 'A fourth reason'], link: 'http://10.20.0.60/' });
const find = (site: Site, l: Partial<SiteLive>): Suggestion[] => {
  const found = newDeviceFindings(factsFor(site, live({ ...l, hosts: [CORE_HOST, ...(l.hosts ?? [])] })));
  sayYes(site, found); // whatever else is checked, saying yes always works
  return found;
};
/** What saying yes adds. */
const added = (s: Suggestion): Device => (s.ops.find((o) => o.op === 'device.add') as Extract<Op, { op: 'device.add' }>).device;
const on = (index: number, n: number, p: Parameters<typeof port>[1] = {}): SiteLive['switches'] => [view(CORE_HOST.key, [port(index, { up: true, macs: [mac(n)], ...p })])];
const bare = siteOf([CORE]);

describe('things on the network that nobody has written down', () => {
  it('offers to add one, with everything the network knows, for somebody to confirm', () => {
    const [s, ...more] = find(bare, { hosts: [HUB] });
    expect(more).toEqual([]);
    expect(s).toMatchObject({
      id: `new-device:${HUB.key}`, kind: 'new-device', title: 'barrel-hub is on the network but not in the record', confidence: 'certain', tone: 'look', action: 'Add to the record', about: { type: 'host', key: HUB.key },
      detail: 'It looks like a sensor made by Sample Sensors. It answers at 10.20.0.60.', because: HUB.because.slice(0, 3),
    });
    expect(added(s)).toMatchObject({ name: 'barrel-hub', kind: 'sensor', status: 'to-confirm', place: { type: 'room', roomId: null, spot: '' }, ip: '10.20.0.60', mac: mac(60), hostname: 'barrel-hub', link: 'http://10.20.0.60/', watch: false });
  });
  it('draws the cable when a switch has proved which port it is on', () => {
    const [s] = find(bare, { hosts: [HUB], switches: on(9, 60, { speed: 100, watts: 4.2, poe: 'at' }) });
    expect(s.ops.at(-1)).toMatchObject({ op: 'cable.add', cable: { a: { type: 'port', deviceId: 'sw', portId: 'lan-9', side: 'front' }, b: { type: 'port', deviceId: added(s).id, portId: 'lan-1', side: 'front' }, origin: 'network', status: 'to-confirm', kind: 'unknown', color: null, speed: 100, watts: 4.2 } });
    expect(s.detail).toContain('It is plugged into Core switch port 9, where the record has nothing.');
    expect(s.because[0]).toBe('The switch hears only this device on port 9');
  });
  it('carries on a run that the record leaves unfinished', () => {
    const site = siteOf([CORE, device('panel', 'patch-panel', { name: 'Panel 1' })], { cables: [cord('sw/lan-9', 'panel/p-4'), cord('sw/lan-10', 'Barrel room wall', { label: 'B-7', notes: 'Long one' })] });
    const [viaPanel] = find(site, { hosts: [HUB], switches: on(9, 60) });
    expect(viaPanel.ops.at(-1)).toMatchObject({ op: 'cable.add', cable: { a: { deviceId: 'panel', portId: 'p-4', side: 'back' } } });
    expect(viaPanel.detail).toContain('It is on Core switch port 9. The record follows that cable as far as Panel 1 port 4 and stops.');
    const [viaWords] = find(site, { hosts: [HUB], switches: on(10, 60) });
    expect(viaWords.ops.at(-1)).toMatchObject({ op: 'cable.update', id: site.cables[1].id, patch: { b: { type: 'port', deviceId: added(viaWords).id }, status: 'to-confirm', notes: 'Long one\nGoes by way of: Barrel room wall' } });
    expect(viaWords.detail).toContain('It is on the end of the cable from Core switch port 10 to “Barrel room wall”.');
  });
  it('adds the device without a cable when the record has something else on that port', () => {
    const site = siteOf([CORE, device('till', 'till', { name: 'Till 3', mac: mac(3) })], { cables: [cord('sw/lan-9', 'till/lan-1')] });
    const [s] = find(site, { hosts: [HUB, host({ mac: mac(3), online: false })], switches: on(9, 60) });
    expect(s.ops.map((o) => o.op)).toEqual(['device.add']);
    expect(s.detail).toContain('It is plugged into Core switch port 9, where the record has Till 3.');
  });
  it('does not guess at a cable when several things are on one port', () => {
    const other = host({ mac: mac(61), ips: ['10.20.0.61'], name: 'barrel-fan', kind: 'iot' });
    const found = find(bare, { hosts: [HUB, other], switches: on(9, 60, { macs: [mac(60), mac(61)] }) });
    expect(found.map((s) => s.ops.some((o) => o.op === 'cable.add'))).toEqual([false, false]);
    expect(found[0].detail).not.toContain('plugged into');
  });
  it('does not plug a phone into a switch: there must be an access point there that nobody knows about', () => {
    const [s] = find(bare, { hosts: [host({ mac: mac(62), ips: ['10.20.0.62'], name: 'Bar-tablet', kind: 'mobile' })], switches: on(9, 62) });
    expect([s.title, s.ops.map((o) => o.op)]).toEqual(['Bar-tablet is on the network but not in the record', ['device.add']]);
  });
  it('says which access point something wireless is on, and draws no cable', () => {
    const site = siteOf([CORE, device('ap', 'access-point', { name: 'Taproom access point', mac: mac(11) })]);
    const wireless = { ...HUB, wifiVia: keyOf(mac(11)) };
    const [s] = find(site, { hosts: [host({ mac: mac(11) }), wireless], switches: on(9, 60) });
    expect(s.detail).toContain('It is on the Wi-Fi, through Taproom access point.');
    expect(s.ops.some((o) => o.op === 'cable.add')).toBe(false);
  });
});

describe('where to look for something that can’t be pinned to a socket', () => {
  const where = (site: Site, l: Partial<SiteLive>): string => find(site, l).find((s) => s.title.startsWith('barrel-hub'))!.detail.replace(/^.*10\.20\.0\.60\. ?/, '');
  const mini = device('mini', 'switch', { name: 'Bar switch', templateId: 'gen-switch-8' });
  it('names the gear it must be behind', () => {
    const phone = device('phone', 'phone', { name: 'Office phone', mac: mac(5) });
    const desk = { hosts: [HUB, host({ mac: mac(5), kind: 'phone' })], switches: on(9, 60, { macs: [mac(5), mac(60)] }) };
    expect(where(siteOf([CORE, phone], { cables: [cord('sw/lan-9', 'phone/lan-1')] }), desk)).toBe('It is somewhere past Office phone, on Core switch port 9.');
    expect(where(siteOf([CORE, mini], { cables: [cord('sw/lan-9', 'mini/lan-8')] }), { hosts: [HUB], switches: on(9, 60) })).toBe('It is somewhere past Bar switch, on Core switch port 9.');
  });
  it('names what else is on that port when nobody has written down how they are joined', () => {
    const fan = host({ mac: mac(61), ips: ['10.20.0.61'], name: 'barrel-fan', kind: 'iot' });
    expect(where(bare, { hosts: [HUB, fan], switches: on(9, 60, { macs: [mac(60), mac(61)] }) })).toBe('Core switch port 9 hears it, along with barrel-fan.');
    // A camera passes nothing on, so there must be something between it and the switch.
    const site = siteOf([CORE, device('cam', 'camera', { name: 'Dock camera', mac: mac(62) })], { cables: [cord('sw/lan-9', 'cam/lan-1')] });
    expect(where(site, { hosts: [HUB, host({ mac: mac(62), kind: 'camera' })], switches: on(9, 60, { macs: [mac(60), mac(62)] }) })).toBe('Core switch port 9 hears it, along with Dock camera.');
  });
  it('goes by the switch nearest to it, and says nothing when there could be two answers', () => {
    const shed = host({ mac: mac(201), kind: 'switch' });
    const site = siteOf([CORE, device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(201) }), mini], { cables: [cord('sw/lan-9', 'shed/lan-8'), cord('shed/lan-3', 'mini/lan-8')] });
    const uplink = view(CORE_HOST.key, [port(9, { up: true, macs: [mac(201), mac(60)] })]);
    const nearest = (macs: number[]): SiteLive['switches'] => [uplink, view(shed.key, [port(8, { up: true, macs: [mac(200)] }), port(3, { up: true, macs: macs.map(mac) }), port(4, { up: true, macs: [mac(60), mac(61)] })])];
    expect(where(site, { hosts: [HUB, shed], switches: nearest([60]).map((v) => ({ ...v, ports: v.ports.filter((p) => p.index !== 4) })) })).toBe('It is somewhere past Bar switch, on Shed switch port 3.');
    expect(where(site, { hosts: [HUB, shed], switches: nearest([60]) })).toBe('');
  });
});

describe('what is not worth adding', () => {
  const nothing = (...hosts: Host[]): void => expect(find(bare, { hosts })).toEqual([]);
  it('leaves visitors’ phones alone, but not fixed gear that hides its address', () => {
    nothing(host({ mac: mac(70), ips: ['10.20.0.70'], kind: 'mobile', privateMac: true }), host({ mac: mac(71), ips: ['10.20.0.71'], privateMac: true }), host({ mac: mac(72), kind: 'laptop', privateMac: true }));
    const [s] = find(bare, { hosts: [host({ mac: mac(73), ips: ['10.20.0.73'], name: 'yard-cam', kind: 'camera', privateMac: true })] });
    expect(s).toMatchObject({ title: 'yard-cam is on the network but not in the record', confidence: 'likely' });
  });
  it('offers a container or a virtual machine, whose address is made up too', () => {
    const page = { port: 3000, proto: 'tcp' as const, name: 'Web page', detail: 'Recipes' };
    const [s] = find(bare, { hosts: [host({ mac: 'da:00:5e:00:53:4a', ips: ['10.20.0.74'], name: 'recipes', privateMac: true, services: [page] })] });
    expect(s).toMatchObject({ kind: 'new-device', confidence: 'likely', about: { type: 'host' } });
  });
  it('leaves out hidden hosts, hosts that have gone, and hosts with nothing to know them by', () => {
    expect(find(bare, { hosts: [HUB], hidden: [HUB.key] })).toEqual([]);
    nothing({ ...HUB, online: false }, host({ name: 'mystery' }), host({ ips: ['fe80::1'] }));
  });
  it('leaves out an address that two routers share', () => { nothing(host({ mac: '00:00:5e:00:01:0a', ips: ['10.20.0.1'], kind: 'router' })); });
  it('knows a recorded computer by its other network card', () => {
    const site = siteOf([CORE, device('pc', 'computer', { name: 'Accounts computer', hostname: 'accounts', mac: mac(5) })]);
    const wired = host({ mac: mac(5), name: 'accounts', kind: 'computer', online: false });
    expect(find(site, { hosts: [wired, host({ mac: mac(90), ips: ['10.20.0.90'], name: 'ACCOUNTS.sbc.local', kind: 'computer', wifiVia: 'x' })] })).toEqual([]);
  });
  it('leaves a recorded device whose address nobody wrote down to be filled in, rather than adding it twice', () => {
    const site = siteOf([CORE, device('cam', 'camera')], { cables: [cord('sw/lan-9', 'cam/lan-1')] });
    expect(find(site, { hosts: [host({ mac: mac(60), ips: ['10.20.0.60'], kind: 'camera' })], switches: on(9, 60) })).toEqual([]);
    // A printer is plainly not that camera.
    expect(find(site, { hosts: [host({ mac: mac(60), ips: ['10.20.0.60'], kind: 'printer', confidence: 0.9 })], switches: on(9, 60) })).toHaveLength(1);
  });
});

describe('what a new device is drawn as', () => {
  it('uses the real model when we have a drawing of it, and brings the drawing along', () => {
    const [s] = find(bare, { hosts: [host({ mac: mac(80), ips: ['10.20.0.80'], maker: 'Ubiquiti', model: 'US-8-60W', kind: 'switch' })] });
    const put = s.ops[0] as Extract<Op, { op: 'template.put' }>;
    expect(put).toMatchObject({ op: 'template.put', template: { maker: 'Ubiquiti', kind: 'switch' } });
    expect(added(s)).toMatchObject({ templateId: put.template.id, kind: 'switch', notes: '' });
  });
  it('does not bring along a drawing the site already has', () => {
    const [s] = find(bare, { hosts: [HUB] });
    expect(s.ops.map((o) => o.op)).toEqual(['device.add']);
    const without = { ...bare, templates: Object.fromEntries(Object.entries(bare.templates).filter(([id]) => id === CORE.templateId)) };
    expect(find(without, { hosts: [HUB] })[0].ops.map((o) => o.op)).toEqual(['template.put', 'device.add']);
  });
  it('writes the model in the notes when there is no drawing of it', () => {
    const [s] = find(bare, { hosts: [{ ...HUB, model: 'BarrelMate 4' }] });
    expect(added(s).notes).toBe('Model, as it gave it to the network: Sample Sensors BarrelMate 4');
  });
  it('picks a switch with enough ports, and keeps the serial number it gave', () => {
    const h = host({ mac: mac(81), ips: ['10.20.0.81'], name: 'shed-switch', kind: 'switch' });
    const ports = [...Array.from({ length: 20 }, (_, i) => port(i + 1)), port(99, { name: 'Vlan1', number: null })];
    const [s] = find(bare, { hosts: [h], switches: [view(h.key, ports, { serial: ' SHED-01 ', firmware: '9.1' })] });
    const t = GENERIC.find((x) => x.id === added(s).templateId)!;
    expect(t.groups.reduce((n, g) => n + (g.kind === 'rj45' ? g.count : 0), 0)).toBe(24);
    expect(added(s)).toMatchObject({ serial: 'SHED-01', firmware: '9.1' });
  });
  it('is plain about knowing nothing', () => {
    const [s] = find(bare, { hosts: [host({ mac: mac(82), ips: ['10.20.0.82'], maker: 'Sample Chips' })] });
    expect(s.title).toBe('Device at 10.20.0.82 is on the network but not in the record');
    expect(s.detail).toBe('Nothing it says gives away what it is, but its network card was made by Sample Chips. It answers at 10.20.0.82.');
    expect(added(s)).toMatchObject({ kind: 'other', templateId: 'gen-other' });
  });
  it('tells things with the same name apart', () => {
    const plug = (n: number): Host => host({ mac: mac(n), ips: [`10.20.0.${n}`], name: 'smart-plug', kind: 'iot' });
    expect(find(bare, { hosts: [plug(83), plug(84), HUB] }).map((s) => added(s).name)).toEqual(['smart-plug at 10.20.0.83', 'smart-plug at 10.20.0.84', 'barrel-hub']);
    // One is recorded already, so the second needs telling apart from it.
    expect(find(siteOf([CORE, device('p', 'iot', { name: 'smart-plug', mac: mac(83) })]), { hosts: [plug(83), plug(84)] }).map((s) => added(s).name)).toEqual(['smart-plug at 10.20.0.84']);
  });
  it('mentions it when the record has given its address to something else', () => {
    const site = siteOf([CORE, device('till', 'till', { name: 'Till 3', mac: mac(3), ip: '10.20.0.60' })]);
    expect(find(site, { hosts: [HUB] })[0].detail).toContain('The record has that address as Till 3’s.');
  });
});

describe('ids of what is added', () => {
  it('are the same every time, so pressing the button twice cannot add it twice', () => {
    const [a, b] = [1, 2].map(() => find(bare, { hosts: [HUB], switches: on(9, 60) })[0]);
    expect(a).toEqual(b);
    const site = sayYes(bare, [a]);
    expect(() => sayYes(site, [a])).toThrow();
    expect(find(site, { hosts: [HUB], switches: on(9, 60) })).toEqual([]);
  });
  it('steps around one that is already taken', () => {
    const { id } = added(find(bare, { hosts: [HUB] })[0]);
    const site = siteOf([CORE, device(id, 'till')]);
    expect(added(find(site, { hosts: [HUB] })[0]).id).not.toBe(id);
  });
  it('says yes to a likely link as readily as a learned address', () => {
    const [s] = find(bare, { hosts: [HUB], switches: on(9, 60, { macs: [] }), links: [seenLink(CORE_HOST.key, 9, HUB.key, { confidence: 'certain', because: 'The switch hears it announce itself on port 9' })] });
    expect(s.ops.at(-1)?.op).toBe('cable.add');
    expect(s.because[0]).toBe('The switch hears it announce itself on port 9');
  });
});
