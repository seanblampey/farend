import { describe, expect, it } from 'vitest';
import type { Device, DevicePatch, Host, Op, Site, SiteLive } from '../../schema.ts';
import { AT, CORE, CORE_HOST, cord, device, host, live, mac, port, sayYes, scanned, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';
import { detailFindings } from './details.ts';
import { factsFor } from './facts.ts';
import { serialIn } from './fill-in.ts';

const find = (devices: Device[], hosts: Host[], p: Partial<SiteLive> = {}, site: Partial<Site> = {}): Suggestion[] => {
  const s = siteOf(devices, site);
  const found = detailFindings(factsFor(s, live({ hosts, lastScan: scanned(), ...p })));
  sayYes(s, found); // whatever else is checked, saying yes always works
  return found;
};
const patchOf = (s: Suggestion): DevicePatch => (s.ops.find((o) => o.op === 'device.update') as Extract<Op, { op: 'device.update' }>).patch;

const player = device('music', 'speaker', { name: 'Music player', mac: mac(24), ip: '10.20.0.24', hostname: 'music' });
const onNet = (p: Partial<Host> = {}): Host => host({ mac: mac(24), ips: ['10.20.0.24'], name: 'music', kind: 'speaker', ...p });

describe('serial numbers and models the record is missing', () => {
  it('offers them once the network knows them', () => {
    const [s, ...more] = find([player], [onNet({ maker: 'Sample Sound Co', model: 'TuneBox 2', system: 'TuneBox OS 4.1, serial number SMP-TB2-0417' })]);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ kind: 'details', title: 'The network knows the model and serial number of Music player', confidence: 'certain', tone: 'tidy', action: 'Update the record', about: { type: 'device', id: 'music' } });
    expect(s.detail).toBe('Its model is Sample Sound Co TuneBox 2 and its serial number is SMP-TB2-0417. The record leaves that out.');
    const site = sayYes(siteOf([player]), [s]);
    const after = site.devices[0];
    expect(after.serial).toBe('SMP-TB2-0417');
    expect(site.templates[after.templateId]).toMatchObject({ maker: 'Sample Sound Co', model: 'TuneBox 2', kind: 'speaker', custom: true });
  });
  it('has nothing to say once they are written down, or were already there in some form', () => {
    const says = onNet({ maker: 'Sample Sound Co', model: 'TuneBox 2', system: 'serial number SMP-1234' });
    expect(find([{ ...player, serial: 'SMP-1234', notes: 'It is a TuneBox 2, behind the bar' }], [says])).toEqual([]);
    const site = sayYes(siteOf([player]), find([player], [says]));
    expect(detailFindings(factsFor(site, live({ hosts: [says] })))).toEqual([]);
  });
  it('does not give a model to equipment somebody has already chosen a drawing for', () => {
    const chosen = Object.values(siteOf([]).templates).map((t) => (t.id === player.templateId ? { ...t, maker: 'Sample Sound Co', model: 'TuneBox 1' } : t));
    expect(find([player], [onNet({ maker: 'Sample Sound Co', model: 'TuneBox 2' })], {}, { templates: Object.fromEntries(chosen.map((t) => [t.id, t])) })).toEqual([]);
  });
  it('uses the real drawing when everything plugged in still fits it, and otherwise only the name', () => {
    const switchWith = (portId: string): Suggestion => find([device('s', 'switch', { name: 'Shed switch', templateId: 'gen-switch-24', mac: mac(81) })], [host({ mac: mac(81), kind: 'switch', maker: 'Ubiquiti', model: 'US-8-60W' })], {}, { cables: [cord(`s/${portId}`, 'Somewhere')] })[0];
    const put = (s: Suggestion): Extract<Op, { op: 'template.put' }> => s.ops[0] as Extract<Op, { op: 'template.put' }>;
    const [small, big] = [put(switchWith('lan-2')), put(switchWith('lan-20'))];
    expect(small.template).toMatchObject({ maker: 'Ubiquiti', custom: false });
    expect(big.template).toMatchObject({ maker: 'Ubiquiti', model: 'US-8-60W', custom: true, groups: siteOf([]).templates['gen-switch-24'].groups });
  });
  it('asks a switch that has told us about itself first', () => {
    const [s] = find([CORE], [CORE_HOST], { switches: [view(CORE_HOST.key, [port(1)], { maker: 'Sample Networks', model: 'SN-48', serial: 'CORE-0001', firmware: '7.1.66' })] });
    expect(s.title).toBe('The network knows the model and serial number of Core switch');
    expect(s.because).toEqual(['It told us when it was asked about its ports']);
    expect(patchOf(s)).toMatchObject({ serial: 'CORE-0001', firmware: '7.1.66' });
  });
  it('finds a serial number in what a device says about itself, unless it mentions two', () => {
    const says = (system: string, ...details: string[]): string => serialIn(host({ system, services: details.map((detail) => ({ port: 80, proto: 'tcp', name: 'Web page', detail })) }));
    expect([says('Serial Number: ABC12345'), says('', 'S/N ZX-99-001'), says('serial no. 0042-77'), says('Serial=K9F8E7')]).toEqual(['ABC12345', 'ZX-99-001', '0042-77', 'K9F8E7']);
    expect([says('Serial console on port 2'), says('serial number unknown'), says('Serial: AB12345', 'Serial: AB99999'), says('')]).toEqual(['', '', '', '']);
    expect(says('Serial: AB12345', 'Serial number AB12345')).toBe('AB12345');
  });
  it('notices when a switch gives a different serial number from the one written down', () => {
    const says = (serial: string): Suggestion[] => find([{ ...CORE, serial: 'CORE-0001', hostname: 'sbc-core' }], [CORE_HOST], { switches: [view(CORE_HOST.key, [port(1)], { serial })] });
    expect(says('CORE-0002')).toEqual([expect.objectContaining({ title: 'Core switch has a different serial number', tone: 'look', ops: [{ op: 'device.update', id: 'sw', patch: { serial: 'CORE-0002' } }] })]);
    expect([says('core 0001'), says('')]).toEqual([[], []]);
  });
});

describe('blanks the network can fill', () => {
  const plain = (n: number, p: Partial<Device> = {}): Device => device(`till-${n}`, 'till', { name: `Till ${n}`, ...p });
  const seen = (n: number, p: Partial<Host> = {}): Host => host({ mac: mac(n), ips: [`10.20.0.${n}`], name: `till-${n}`, kind: 'till', ...p });
  it('fills in an address, a MAC and a name, and never writes over what is there', () => {
    const [s] = find([plain(1, { ip: '10.20.0.1' })], [seen(1, { name: 'POS-01', link: 'http://10.20.0.1/' })]);
    expect(s).toMatchObject({ title: 'The network can fill in blanks for Till 1', detail: `Its hardware address (MAC) is ${mac(1)} and it calls itself POS-01. The record leaves that out.`, confidence: 'certain', tone: 'tidy' });
    expect(patchOf(s)).toEqual({ mac: mac(1), hostname: 'POS-01', link: 'http://10.20.0.1/' });
  });
  it('does not bother anyone about a name that only repeats the device’s own, or a missing link', () => {
    expect(find([plain(1, { ip: '10.20.0.1', mac: mac(1) })], [seen(1, { link: 'http://10.20.0.1/' })])).toEqual([]);
  });
  it('is less sure when only the name says which one it is', () => { expect(find([plain(1)], [seen(1)])[0].confidence).toBe('likely'); });
  it('does not write down a MAC that keeps changing, or the address of something that has gone', () => {
    expect(find([plain(1, { ip: '10.20.0.1' })], [seen(1, { privateMac: true })])).toEqual([]);
    expect(patchOf(find([plain(1)], [seen(1, { online: false }), seen(2)])[0])).toEqual({ mac: mac(1), hostname: 'till-1' });
  });
  it('puts more than a few of them together', () => {
    const list = [5, 4, 3, 2, 1];
    const found = find(list.map((n) => plain(n, { ip: `10.20.0.${n}` })), list.map((n) => seen(n)));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ id: 'details:blanks', title: 'The network can fill in blanks for 5 devices', about: { type: 'site' } });
    expect(found[0].detail).toBe('Addresses, hardware addresses (MAC) and network names for Till 1, Till 2, Till 3 and 2 more. Nothing already in the record changes.');
    expect(found[0].ops).toHaveLength(5);
    expect(find(list.slice(0, 3).map((n) => plain(n, { ip: `10.20.0.${n}` })), list.map((n) => seen(n)))).toHaveLength(3);
  });
  it('gives a device that was only drawn its address, once a switch shows what is on its port', () => {
    const site = { cables: [cord('sw/lan-9', 'cam/lan-1')] };
    const [s, ...more] = find([{ ...CORE, hostname: 'sbc-core' }, device('cam', 'camera', { name: 'Yard camera' })], [CORE_HOST, host({ mac: mac(60), ips: ['10.20.0.60'], kind: 'camera' })], { switches: [view(CORE_HOST.key, [port(9, { up: true, macs: [mac(60)] })])] }, site);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ title: 'The network has found Yard camera', confidence: 'likely', about: { type: 'device', id: 'cam' }, ops: [{ op: 'device.update', id: 'cam', patch: { ip: '10.20.0.60', mac: mac(60) } }] });
    expect(s.detail).toBe(`The record has it on Core switch port 9 but not its address. What answers on that port tells us its address is 10.20.0.60 and its hardware address (MAC) is ${mac(60)}.`);
  });
});

describe('things that had no name of their own when they were written down', () => {
  const nameless = (n: number, p: Partial<Device> = {}): Device => device(`d${n}`, 'tv', { name: `TV or streamer at 10.20.0.${n}`, mac: mac(n), ip: `10.20.0.${n}`, ...p });
  const known = (n: number, p: Partial<Host> = {}): Host => host({ mac: mac(n), ips: [`10.20.0.${n}`], kind: 'tv', name: `Screen ${n}`, ...p });
  it('get the one the network has for them now', () => {
    const [s, ...more] = find([nameless(32)], [known(32, { name: 'Games console' })]);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ kind: 'details', title: 'The network has a name for TV or streamer at 10.20.0.32', detail: 'It goes by Games console. The record leaves that out.', tone: 'tidy', action: 'Update the record', about: { type: 'device', id: 'd32' } });
    expect(patchOf(s)).toEqual({ name: 'Games console', hostname: 'Games console' });
    expect(detailFindings(factsFor(sayYes(siteOf([nameless(32)]), [s]), live({ hosts: [known(32, { name: 'Games console' })] })))).toEqual([]);
  });
  it('are told about in one go with whatever else is missing', () => {
    const [s] = find([nameless(32, { mac: '' })], [known(32, { name: 'Games console', names: [{ source: 'mdns', name: 'gc-01' }] })]);
    expect(s).toMatchObject({ title: 'The network has a name for TV or streamer at 10.20.0.32', detail: `Its hardware address (MAC) is ${mac(32)}, it goes by Games console and it calls itself gc-01. The record leaves that out.` });
    const [t] = find([nameless(33)], [known(33, { name: 'Games console', system: 'serial number SMP-1234' })]);
    expect(t).toMatchObject({ title: 'The network knows the serial number of TV or streamer at 10.20.0.33', detail: 'Its serial number is SMP-1234 and it goes by Games console. The record leaves that out.' });
    expect(patchOf(t)).toMatchObject({ serial: 'SMP-1234', name: 'Games console' });
  });
  it('are never called what somebody else already is', () => {
    const found = find([nameless(32), nameless(33), nameless(34), device('tv', 'tv', { name: 'Screen' })], [known(32, { name: 'Lounge' }), known(33, { name: 'Lounge' }), known(34, { name: 'Screen' })]);
    expect(found.map((s) => patchOf(s).name)).toEqual(['Lounge at 10.20.0.32', 'Lounge at 10.20.0.33', 'Screen at 10.20.0.34']);
    const site = sayYes(siteOf([nameless(32), nameless(33)]), find([nameless(32), nameless(33)], [known(32, { name: 'Lounge' }), known(33, { name: 'Lounge' })]));
    // Not even when the other one has gone since.
    expect(find([site.devices[0]], [known(32, { name: 'Lounge' })])).toEqual([]);
  });
  it('are left alone when all the network has is a model, and when somebody has named them', () => {
    expect(find([nameless(32, { notes: 'It is a TuneBox 2' })], [known(32, { name: '', model: 'TuneBox 2' })])).toEqual([]);
    expect(find([nameless(32, { name: 'Telly', hostname: 'telly' })], [known(32, { name: 'Games console' })])).toEqual([]);
  });
  it('get a name somebody chose in place of their model, but not one a machine made up', () => {
    const printer = device('d31', 'printer', { name: 'Sample Print Co LP-20', mac: mac(31), ip: '10.20.0.31', hostname: 'prn' });
    const says = (name: string): Suggestion[] => find([printer], [host({ mac: mac(31), ips: ['10.20.0.31'], kind: 'printer', maker: 'Sample Print Co', model: 'LP-20', name })]).filter((s) => !s.title.includes('knows the model'));
    expect(says('Office printer')).toEqual([expect.objectContaining({ title: 'The network has a name for Sample Print Co LP-20', detail: 'It goes by Office printer. The record leaves that out.', ops: [{ op: 'device.update', id: 'd31', patch: { name: 'Office printer' } }] })]);
    expect([says('PRN0053'), says('Sample Print Co LP-20 (F2A1B3)'), says('')]).toEqual([[], [], []]);
  });
  it('go by their model until they have a name, once that is known', () => {
    expect(patchOf(find([nameless(32)], [known(32, { name: '', maker: 'Sample Sound Co', model: 'TuneBox 2' })])[0])).toMatchObject({ name: 'Sample Sound Co TuneBox 2' });
  });
  it('are put together when there are more than a few', () => {
    const list = [36, 35, 34, 33, 32];
    const [s, ...more] = find(list.map((n) => nameless(n)), list.map((n) => known(n)));
    expect(more).toEqual([]);
    expect(s).toMatchObject({ id: 'details:names', title: 'The network has names for 5 devices', action: 'Update the record', about: { type: 'site' } });
    expect(s.detail).toBe('TV or streamer at 10.20.0.32 goes by Screen 32, TV or streamer at 10.20.0.33 goes by Screen 33, TV or streamer at 10.20.0.34 goes by Screen 34 and 2 more. The record leaves that out.');
    expect(s.ops).toHaveLength(5);
  });
  it('keep the new name when they have moved to another address as well', () => {
    const [moved, named] = find([nameless(32)], [known(32, { ips: ['10.20.0.77'], name: 'Games console' })]);
    expect(moved).toMatchObject({ kind: 'new-address', ops: [{ op: 'device.update', id: 'd32', patch: { ip: '10.20.0.77', name: 'Games console' } }] });
    expect(patchOf(named)).toMatchObject({ name: 'Games console' });
  });
  it('are still offered it after a no to something else about them', () => {
    const [device, now] = [nameless(33), known(33, { name: 'Games console', system: 'serial number SMP-1234' })];
    const [serial] = find([device], [now]);
    expect(find([device], [now], { dismissed: [serial.id] }).filter((s) => s.id !== serial.id)).toEqual([expect.objectContaining({ title: 'The network has a name for TV or streamer at 10.20.0.33' })]);
  });
});

describe('addresses that have changed', () => {
  const printer = device('printer', 'printer', { name: 'Office printer', mac: mac(30), ip: '10.20.0.30', hostname: 'office-printer', link: 'http://10.20.0.30/status' });
  const now = (p: Partial<Host> = {}): Host => host({ mac: mac(30), ips: ['10.20.0.77'], name: 'office-printer', kind: 'printer', ...p });
  it('offers the new one, and keeps the link pointing at it', () => {
    const [s, ...more] = find([printer], [now()]);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ kind: 'new-address', title: 'Office printer has a new address', confidence: 'certain', tone: 'tidy', ops: [{ op: 'device.update', id: 'printer', patch: { ip: '10.20.0.77', link: 'http://10.20.0.77/status' } }] });
    expect(s.detail).toBe('The record says 10.20.0.30. The same hardware now answers at 10.20.0.77, and nothing of its answers at the old one.');
    expect(s.because).toEqual([`Its hardware address (MAC) is still ${mac(30)}`]);
  });
  it('takes the old one out of its name too, where Farend put it when the thing had no name of its own', () => {
    const patchFor = (name: string): unknown => find([{ ...printer, name, link: '' }], [now({ name: '' })])[0].ops[0];
    expect(patchFor('Printer at 10.20.0.30')).toMatchObject({ patch: { ip: '10.20.0.77', name: 'Printer at 10.20.0.77' } });
    for (const name of ['Printer', 'Printer at 10.20.0.3', 'Printer at 10.20.0.301', 'Printer at 110.20.0.30']) expect(patchFor(name)).toMatchObject({ patch: { ip: '10.20.0.77' } });
    for (const name of ['Printer', 'Printer at 10.20.0.3', 'Printer at 10.20.0.301', 'Printer at 110.20.0.30']) expect(patchFor(name)).not.toHaveProperty('patch.name');
  });
  it('is less sure when only the name matches', () => { expect(find([{ ...printer, mac: '' }], [now()])[0]).toMatchObject({ kind: 'new-address', confidence: 'likely', because: ['It calls itself office-printer'] }); });
  it('says nothing when the old one still works, nobody looked there, or it gave itself an address', () => {
    expect(find([printer], [now({ ips: ['10.20.0.30', '10.20.0.77'] })])).toEqual([]);
    expect(find([printer], [now()], { lastScan: scanned(['10.20.0.77']) })).toEqual([]);
    expect(find([printer], [now({ ips: ['169.254.3.4'] })])).toEqual([]);
    expect(find([printer], [now({ ips: ['2001:db8::30'] })])).toEqual([]);
    expect(find([printer], [now({ online: false })])).toEqual([]);
  });
  it('does not chase things that move about', () => {
    expect(find([device('ipad', 'mobile', { mac: mac(30), ip: '10.20.0.30', hostname: 'office-printer' })], [now({ kind: 'mobile' })])).toEqual([]);
    expect(find([printer], [now({ kind: 'laptop' })])).toHaveLength(1); // the record knows better than the scan
  });
});

describe('gear that has been replaced', () => {
  const old = device('till-3', 'till', { name: 'Till 3', mac: mac(3), ip: '10.20.0.133', hostname: 'till-3', serial: 'T-0003' });
  const fresh = host({ mac: mac(90), ips: ['10.20.0.133'], name: 'till-3', kind: 'till', firstSeen: AT });
  it('says so when the name and address are the same but the hardware is not', () => {
    for (const hosts of [[fresh], [fresh, host({ mac: mac(3), ips: ['10.20.0.133'], name: 'till-3', online: false })]]) {
      const [s, ...more] = find([old], hosts);
      expect(more).toEqual([]);
      expect(s).toMatchObject({ kind: 'details', title: 'Till 3 looks like it has been replaced', confidence: 'likely', tone: 'look', about: { type: 'device', id: 'till-3' } });
      expect(s.detail).toContain('Check its serial number as well: the record still has T-0003.');
      expect(patchOf(s)).toMatchObject({ mac: mac(90) });
    }
  });
  it('takes the same name at another address for a second network card', () => { expect(find([old], [{ ...fresh, ips: ['10.20.0.200'] }])).toEqual([]); });
});
