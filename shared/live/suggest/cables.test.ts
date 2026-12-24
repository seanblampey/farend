import { describe, expect, it } from 'vitest';
import type { Device, Host, Site, SiteLive, SwitchPort } from '../../schema.ts';
import { CORE, CORE_HOST, cord, device, host, hostsFor, keyOf, live, mac, port, sayYes, seenLink, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';
import { cableFindings } from './cables.ts';
import { factsFor } from './facts.ts';

const cam = (n: number, p: Partial<Device> = {}): Device => device(`cam-${n}`, 'camera', { name: `Camera ${n}`, mac: mac(n), ...p });
/** Core switch ports and the addresses seen on each. The rest have no link. */
const ports = (seen: Record<number, number[]>, p: Record<number, Partial<SwitchPort>> = {}): SwitchPort[] =>
  Array.from({ length: 12 }, (_, i) => i + 1).map((n) => port(n, { up: seen[n] !== undefined, macs: (seen[n] ?? []).map(mac), ...p[n] }));
const find = (site: Site, core: SwitchPort[], p: Partial<SiteLive> = {}): Suggestion[] => {
  const found = cableFindings(factsFor(site, live({ hosts: hostsFor(site), switches: [view(CORE_HOST.key, core)], ...p })));
  sayYes(site, found); // whatever else is checked, saying yes always works
  return found;
};
const sees = (index: number, n: number): NonNullable<SiteLive['links']>[number] => seenLink(CORE_HOST.key, index, keyOf(mac(n)), { confidence: 'certain', because: `The switch hears it announce itself on port ${index}` });
/** What the record says after saying yes, which should leave nothing more to say. */
const settle = (site: Site, core: SwitchPort[], p: Partial<SiteLive> = {}): Site => {
  const after = sayYes(site, find(site, core, p));
  expect(find(after, core, p)).toEqual([]);
  return after;
};

describe('cables nobody wrote down', () => {
  it('offers the cable a switch has proved', () => {
    const site = siteOf([CORE, cam(1)]);
    const [s, ...more] = find(site, ports({ 9: [1] }, { 9: { speed: 100, watts: 5 } }));
    expect(more).toEqual([]);
    expect(s).toMatchObject({ id: 'new-cable:sw:lan-9:cam-1', kind: 'new-cable', title: 'Camera 1 is plugged into Core switch port 9', detail: 'The record has nothing in that port.', confidence: 'likely', tone: 'tidy', action: 'Add to the record', about: { type: 'port', deviceId: 'sw', portId: 'lan-9' } });
    expect(s.ops).toEqual([{ op: 'cable.add', cable: expect.objectContaining({ a: { type: 'port', deviceId: 'sw', portId: 'lan-9', side: 'front' }, b: { type: 'port', deviceId: 'cam-1', portId: 'lan-1', side: 'front' }, origin: 'network', status: 'to-confirm', speed: 100, watts: 5 }) }]);
    // A switch can’t see what sort of cable it is, or its colour, so nothing is written down about those.
    expect(s.ops).toMatchObject([{ cable: { kind: 'unknown', color: null } }]);
    settle(site, ports({ 9: [1] }));
  });
  it('is certain when the device introduced itself', () => {
    const [s] = find(siteOf([CORE, cam(1)]), ports({ 9: [1, 2, 3] }), { links: [sees(9, 1)] });
    expect(s).toMatchObject({ confidence: 'certain', because: ['The switch hears it announce itself on port 9'] });
  });
  it('leaves a port alone when the scan has worked out that switch and says nothing about it', () => {
    const site = siteOf([CORE, cam(1), cam(2)]);
    const both = ports({ 8: [1], 9: [2] });
    expect(find(site, both).map((s) => s.about)).toEqual([{ type: 'port', deviceId: 'sw', portId: 'lan-8' }, { type: 'port', deviceId: 'sw', portId: 'lan-9' }]);
    expect(find(site, both, { links: [sees(8, 1)] }).map((s) => s.about)).toEqual([{ type: 'port', deviceId: 'sw', portId: 'lan-8' }]);
  });
  it('joins up runs that both stop at a patch panel or at words', () => {
    const panel = device('panel', 'patch-panel', { name: 'Panel 1' });
    const oneSide = siteOf([CORE, panel, cam(1)], { cables: [cord('sw/lan-9', 'panel/p-4')] });
    expect(find(oneSide, ports({ 9: [1] }))[0].detail).toBe('The record follows the cable from Core switch port 9 as far as Panel 1 port 4 and stops there.');
    expect(settle(oneSide, ports({ 9: [1] })).cables[1]).toMatchObject({ a: { deviceId: 'panel', portId: 'p-4', side: 'back' }, b: { deviceId: 'cam-1' } });

    const farSide = siteOf([CORE, panel, cam(1)], { cables: [cord('panel/p-4/back', 'cam-1/lan-1')] });
    expect(find(farSide, ports({ 9: [1] }))[0].detail).toBe('The record has nothing in that port. It follows the one from Camera 1 as far as Panel 1 port 4.');
    expect(settle(farSide, ports({ 9: [1] })).cables[1]).toMatchObject({ a: { deviceId: 'sw', portId: 'lan-9' }, b: { deviceId: 'panel', portId: 'p-4', side: 'front' } });

    const words = siteOf([CORE, panel, cam(1)], { cables: [cord('sw/lan-9', 'panel/p-4'), cord('cam-1/lan-1', 'Wall by the tanks')] });
    expect(settle(words, ports({ 9: [1] })).cables[1]).toMatchObject({ a: { deviceId: 'cam-1' }, b: { deviceId: 'panel', portId: 'p-4', side: 'back' }, notes: 'Goes by way of: Wall by the tanks', status: 'to-confirm' });
  });
  it('leaves it to a person when each side stops at a different patch panel', () => {
    const site = siteOf([CORE, device('p1', 'patch-panel', { name: 'Panel 1' }), device('p2', 'patch-panel', { name: 'Panel 2' }), cam(1)], { cables: [cord('sw/lan-9', 'p1/p-4'), cord('p2/p-6/back', 'cam-1/lan-1')] });
    const [s] = find(site, ports({ 9: [1] }));
    expect(s).toMatchObject({ ops: [], action: '' });
    expect(s.detail).toBe('The record follows the cable from Core switch port 9 as far as Panel 1 port 4 and stops there. It follows the one from Camera 1 as far as Panel 2 port 6. Follow both to see how they meet, and join them up in the record.');
  });
  it('says which end to check when the device has more than one free socket', () => {
    const files = device('files', 'storage', { name: 'File store', mac: mac(1), templateId: 'gen-storage' }); // two ports, just alike
    const [s] = find(siteOf([CORE, files]), ports({ 9: [1] }));
    expect(s.detail).toBe('The record has nothing in that port. The network can’t tell which port it is in on File store, so this puts it in File store port LAN 1 until somebody checks.');
    expect(s.ops[0]).toMatchObject({ cable: { b: { portId: 'lan-1' }, notes: 'The network can’t tell which port this is in on File store. Check that end.' } });
    // A cable that is written down as going into the wall is more likely than one nobody mentioned.
    const [t] = find(siteOf([CORE, files], { cables: [cord('files/lan-2', 'Wall by the tanks')] }), ports({ 9: [1] }));
    expect(t.ops[0]).toMatchObject({ op: 'cable.update', patch: { b: { type: 'port', deviceId: 'sw', portId: 'lan-9' }, notes: 'Goes by way of: Wall by the tanks' } });
  });
  it('gives two cables to one device two different sockets', () => {
    const site = siteOf([CORE, device('files', 'storage', { name: 'File store', mac: mac(1), templateId: 'gen-storage' })]);
    const found = find(site, ports({ 9: [], 10: [], 11: [] }), { links: [9, 10, 11].map((n) => sees(n, 1)) });
    expect(found.flatMap((s) => s.ops).map((o) => (o.op === 'cable.add' && o.cable.b.type === 'port' ? o.cable.b.portId : ''))).toEqual(['lan-1', 'lan-2']);
    expect(found[2]).toMatchObject({ ops: [], action: '' }); // a third cable has nowhere to go on something with two ports
    expect(found[2].detail).toBe('The record has nothing in that port. There is no telling which port it is in on File store, so follow the cable and write it down.');
  });
  it('finds both cables of something plugged into two ports that work as one', () => {
    const site = siteOf([CORE, device('files', 'storage', { name: 'File store', mac: mac(1), templateId: 'gen-storage' })]);
    const found = find(site, ports({ 9: [1], 10: [1] }), { links: [9, 10].map((n) => seenLink(CORE_HOST.key, n, keyOf(mac(1)))) });
    expect(found.map((s) => s.title)).toEqual(['File store is plugged into Core switch port 10', 'File store is plugged into Core switch port 9']);
    expect(sayYes(site, found).cables).toHaveLength(2);
    // Something with one socket can't be on both, so there is no telling which it is.
    expect(find(siteOf([CORE, cam(1)]), ports({ 9: [1], 10: [1] }))).toEqual([]);
  });
  it('gives one socket one cable, even when the network has it in two places', () => {
    const panel = device('panel', 'patch-panel', { name: 'Panel 1' });
    const both = [ports({ 9: [], 10: [] }), { links: [sees(9, 1), sees(10, 1)] }] as [SwitchPort[], Partial<SiteLive>];
    for (const cables of [[], [cord('panel/p-4/back', 'cam-1/lan-1')], [cord('cam-1/lan-1', 'Wall by the tanks')]]) {
      const [first, second, ...more] = find(siteOf([CORE, panel, cam(1)], { cables }), ...both);
      expect([more.length, first.ops.length, second.ops.length]).toEqual([0, 1, 0]);
      expect(second.detail).toBe('The record has nothing in that port. The network also has a different cable in Camera 1, so one of the two is out of date.');
    }
    const elsewhere = siteOf([CORE, cam(1), device('files', 'storage', { templateId: 'gen-storage' })], { cables: [cord('files/lan-1', 'cam-1/lan-1')] });
    const [s] = find(elsewhere, ports({ 9: [1] }));
    expect(s).toMatchObject({ ops: [], detail: 'The record has nothing in that port. It has a different cable in Camera 1, so one of the two is out of date.' });
  });
  it('reports a cable between two switches once, in the ports they both name', () => {
    const [shed, shedHost] = [device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(201) }), host({ mac: mac(201), kind: 'switch' })];
    const site = siteOf([CORE, shed]);
    const p = {
      hosts: [CORE_HOST, shedHost], switches: [view(CORE_HOST.key, ports({ 9: [201] })), view(shedHost.key, [port(8, { up: true, macs: [mac(200)] })])],
      links: [sees(9, 201), seenLink(shedHost.key, 8, CORE_HOST.key, { confidence: 'certain' })],
    };
    const found = find(site, [], p);
    expect(found).toHaveLength(1);
    expect(found[0].ops[0]).toMatchObject({ cable: { a: { deviceId: 'shed', portId: 'lan-8' }, b: { deviceId: 'sw', portId: 'lan-9' } } });
  });
});

describe('when to keep quiet', () => {
  const recorded = siteOf([CORE, cam(1), cam(2)], { cables: [cord('sw/lan-1', 'cam-1/lan-1'), cord('sw/lan-2', 'cam-2/lan-1')] });
  it('has nothing to say about a record that is right', () => { expect(find(recorded, ports({ 1: [1], 2: [2] }))).toEqual([]); });
  it('takes a computer behind a phone as normal', () => {
    const site = siteOf([CORE, device('phone', 'phone', { mac: mac(5) }), device('pc', 'computer', { mac: mac(6) })], { cables: [cord('sw/lan-1', 'phone/lan-1'), cord('phone/pc-1', 'pc/lan-1')] });
    expect(find(site, ports({ 1: [5, 6] }))).toEqual([]);
    expect(find(site, ports({ 1: [6] }))).toEqual([]); // the phone has not spoken for a while
    // Even when nobody wrote down that it goes through the phone.
    const straight = siteOf([CORE, device('phone', 'phone', { mac: mac(5) }), device('pc', 'computer', { mac: mac(6) })], { cables: [cord('sw/lan-1', 'pc/lan-1')] });
    expect(find(straight, ports({ 1: [5, 6] }), { links: [sees(1, 5)] })).toEqual([]);
  });
  it('takes an access point full of Wi-Fi clients as normal', () => {
    const site = siteOf([CORE, device('ap', 'access-point', { mac: mac(5) }), ...[6, 7, 8].map((n) => device(`d${n}`, 'iot', { mac: mac(n) }))], { cables: [cord('sw/lan-1', 'ap/lan-1')] });
    const hosts = hostsFor(site).map((h) => (h.mac === mac(5) || h.mac === mac(200) ? h : { ...h, wifiVia: keyOf(mac(5)) }));
    expect(find(site, ports({ 1: [5, 6, 7, 8] }), { hosts })).toEqual([]);
    expect(find(site, ports({ 1: [6] }), { hosts })).toEqual([]);
  });
  it('does not take what is behind a simple switch for something plugged straight in', () => {
    const site = siteOf([CORE, device('mini', 'switch', { name: 'Bar switch', templateId: 'gen-switch-8' }), cam(1), cam(2)], { cables: [cord('sw/lan-1', 'mini/lan-8')] });
    expect(find(site, ports({ 1: [1, 2] }))).toEqual([]);
    expect(find(site, ports({ 1: [1] }))).toEqual([]); // only one of them has spoken lately
  });
  it('makes nothing of phones and laptops, or things that have gone', () => {
    expect(find(siteOf([CORE, device('lap', 'laptop', { mac: mac(1) })]), ports({ 9: [1] }))).toEqual([]);
    const site = siteOf([CORE, cam(1)]);
    expect(find(site, ports({ 9: [1] }), { hidden: [keyOf(mac(1))] })).toHaveLength(1); // it was hidden before it was written down
    expect(find(site, ports({ 9: [1] }), { hosts: hostsFor(site).map((h) => ({ ...h, online: h.mac === mac(200) })) })).toEqual([]);
  });
  it('believes neither of two switches that both seem to have it', () => {
    const site = siteOf([CORE, device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(201) }), cam(1)]);
    const switches = [view(CORE_HOST.key, ports({ 9: [1] })), view(keyOf(mac(201)), [port(3, { up: true, macs: [mac(1)] })])];
    expect(find(site, [], { switches })).toEqual([]);
    expect(find(site, [], { switches: switches.slice(1) })).toHaveLength(1);
  });
  it('is no surer than the scan was', () => {
    const site = siteOf([CORE, cam(1)]);
    const guess = seenLink(CORE_HOST.key, 9, keyOf(mac(1)), { confidence: 'guess', because: 'The switch hears only this virtual machine on port 9, so the computer it runs on should be what is plugged in' });
    expect(find(site, ports({ 9: [1] }), { links: [guess] })).toEqual([]);
    expect(find(site, ports({ 9: [1] }), { hosts: hostsFor(site).map((h) => ({ ...h, wifiVia: h.mac === mac(1) ? 'some-ap' : '' })) })).toEqual([]);
  });
  it('does not trust a switch that has gone quiet', () => {
    const site = siteOf([CORE, cam(1)]);
    expect(find(site, ports({ 9: [1] }), { hosts: hostsFor(site).map((h) => ({ ...h, online: h.mac !== mac(200) })) })).toEqual([]);
  });
});

describe('a far end that is not what the record says', () => {
  const site = siteOf([CORE, cam(1), cam(2)], { cables: [cord('sw/lan-1', 'cam-1/lan-1', { label: 'A-01', status: 'confirmed' })] });
  const quiet = (n: number, s: Site = site): Host[] => hostsFor(s).map((h) => ({ ...h, online: h.mac !== mac(n) }));
  it('says what is there instead, and can swap the far end over', () => {
    const [s, ...more] = find(site, ports({ 1: [2] }), { hosts: quiet(1) });
    expect(more).toEqual([]);
    expect(s).toMatchObject({ id: 'different-far-end:sw:lan-1:cam-2', kind: 'different-far-end', title: 'Core switch port 1 goes to Camera 2, not Camera 1', tone: 'look', confidence: 'likely', action: 'Update the record', about: { type: 'port', deviceId: 'sw', portId: 'lan-1' } });
    expect(s.detail).toBe('The record has Camera 1 on the far end, but the switch sees Camera 2 there. Camera 1 has gone quiet. If Camera 2 has taken its place, this puts it on the far end of that cable in the record.');
    const after = settle(site, ports({ 1: [2] }), { hosts: quiet(1) });
    expect(after.cables).toEqual([expect.objectContaining({ id: site.cables[0].id, label: 'A-01', status: 'to-confirm', b: { type: 'port', deviceId: 'cam-2', portId: 'lan-1', side: 'front' } })]);
  });
  it('says so when the recorded one still answers somewhere', () => {
    expect(find(site, ports({ 1: [2] }))[0].detail).toContain('Camera 1 still answers, though no switch can say which port it is on now.');
  });
  it('goes by several addresses on one port only when the recorded device is not among them', () => {
    expect(find(site, ports({ 1: [1, 2] }), { links: [sees(1, 2)] })).toEqual([]);
    expect(find(site, ports({ 1: [2, 9] }))).toEqual([]); // nothing proves which of the two is on the end
    expect(find(site, ports({ 1: [2, 9] }), { links: [sees(1, 2)] })[0]).toMatchObject({ kind: 'different-far-end', confidence: 'certain' });
  });
  it('leaves the change to a person when a patch panel is on the way', () => {
    const viaPanel = siteOf([CORE, device('panel', 'patch-panel'), cam(1), cam(2)], { cables: [cord('sw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'cam-1/lan-1')] });
    const [s] = find(viaPanel, ports({ 1: [2] }), { hosts: quiet(1, viaPanel) });
    expect(s).toMatchObject({ kind: 'different-far-end', ops: [], action: '' });
    expect(s.detail).toContain('Follow the cable and change whichever end is wrong.');
  });
  it('does not name something the network has never seen as wrong', () => {
    expect(find(site, ports({ 1: [2] }), { hosts: hostsFor(site).filter((h) => h.mac !== mac(1)) })).toEqual([]);
  });
  it('says one device moved, rather than that two far ends are wrong', () => {
    const both = siteOf([CORE, cam(1), cam(2)], { cables: [cord('sw/lan-1', 'cam-1/lan-1'), cord('sw/lan-2', 'cam-2/lan-1')] });
    expect(find(both, ports({ 1: [2], 2: [1] })).map((s) => s.kind)).toEqual(['moved']);
    expect(find(both, ports({ 1: [2], 3: [1] })).map((s) => s.kind)).toEqual(['moved']);
  });
});
