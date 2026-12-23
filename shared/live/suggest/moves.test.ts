import { describe, expect, it } from 'vitest';
import { makeRack } from '../../make.ts';
import type { Device, Place, Site, SiteLive, SwitchPort } from '../../schema.ts';
import { recordedFarEnd } from '../paths.ts';
import { CORE, CORE_HOST, cord, device, hostsFor, keyOf, live, mac, port, sayYes, seenLink, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';
import { cableFindings } from './cables.ts';
import { factsFor } from './facts.ts';

const till = (n: number, p: Partial<Device> = {}): Device => device(`till-${n}`, 'till', { name: `Till ${n}`, mac: mac(n), ...p });
type Seen = Record<number, number | number[]>;
/** Switch ports and what is seen on each. The rest have no link. */
const ports = (seen: Seen, count = 12): SwitchPort[] => Array.from({ length: count }, (_, i) => port(i + 1, { up: seen[i + 1] !== undefined, macs: [seen[i + 1] ?? []].flat().map(mac) }));
const find = (site: Site, core: Seen, p: Partial<SiteLive> = {}): Suggestion[] => {
  const found = cableFindings(factsFor(site, live({ hosts: hostsFor(site), switches: [view(CORE_HOST.key, ports(core))], ...p })));
  sayYes(site, found); // whatever else is checked, saying yes always works
  return found;
};
/** Says yes, checks that settles it, and gives back which switch port each device is on in the record. */
const settle = (site: Site, core: Seen, p: Partial<SiteLive> = {}): Record<string, string | undefined> => {
  const after = sayYes(site, find(site, core, p));
  expect(find(after, core, p)).toEqual([]);
  return Object.fromEntries(after.devices.filter((d) => d.kind === 'till').map((d) => { const far = recordedFarEnd(after, { deviceId: d.id, portId: 'lan-1' }); return [d.id, far ? `${far.deviceId}/${far.portId}` : undefined]; }));
};
/** Tills 1 to 4 on ports 1 to 4, each on its own lead. */
const wired = siteOf([CORE, till(1), till(2), till(3), till(4)], { cables: [1, 2, 3, 4].map((n) => cord(`sw/lan-${n}`, `till-${n}/lan-1`, { label: `A-0${n}` })) });

describe('a device on another port', () => {
  it('moves the lead in the record, and keeps everything else about it', () => {
    const [s, ...more] = find(wired, { 1: 1, 2: 2, 7: 3, 4: 4 });
    expect(more).toEqual([]);
    expect(s).toMatchObject({
      id: 'moved:till-3:sw:lan-7', kind: 'moved', title: 'Till 3 has moved to Core switch port 7', tone: 'look', confidence: 'likely', action: 'Update the record', about: { type: 'device', id: 'till-3' },
      detail: 'The record has it on Core switch port 3. The lead keeps everything else written about it.', because: ['The switch hears only this device on port 7', 'Core switch port 3 has no link'],
    });
    expect(s.ops).toEqual([{ op: 'cable.update', id: wired.cables[2].id, patch: { a: { type: 'port', deviceId: 'sw', portId: 'lan-7', side: 'front' }, status: 'to-confirm' } }]);
    expect(settle(wired, { 1: 1, 2: 2, 7: 3, 4: 4 })['till-3']).toBe('sw/lan-7');
  });
  it('changes only the lead at the switch end when it goes through a patch panel', () => {
    const site = siteOf([CORE, device('panel', 'patch-panel', { name: 'Panel 1' }), till(3)], { cables: [cord('sw/lan-3', 'panel/p-3'), cord('panel/p-3/back', 'till-3/lan-1')] });
    const [s] = find(site, { 7: 3 });
    expect(s.detail).toBe('The record has it on Core switch port 3. Only the lead at the switch end changes. The cable in the wall stays as it is.');
    expect(s.ops).toEqual([expect.objectContaining({ id: site.cables[0].id, patch: expect.objectContaining({ a: { type: 'port', deviceId: 'sw', portId: 'lan-7', side: 'front' } }) })]);
    expect(settle(site, { 7: 3 })['till-3']).toBe('sw/lan-7');
  });
  it('keeps a flag on the cable, and does not mark it as only needing confirming', () => {
    const site = { ...wired, cables: wired.cables.map((c, i) => (i === 2 ? { ...c, status: 'flagged' as const, flag: 'Loose' } : c)) };
    expect(sayYes(site, find(site, { 1: 1, 2: 2, 7: 3, 4: 4 })).cables[2]).toMatchObject({ status: 'flagged', flag: 'Loose' });
  });
  it('says nothing while the old port still sees it, or could', () => {
    expect(find(wired, { 1: 1, 2: 2, 3: 3, 7: 3, 4: 4 })).toEqual([]);
    expect(find(wired, { 1: 1, 2: 2, 3: [], 7: [], 4: 4 })).toEqual([]);
  });
  it('is sure when it introduced itself, even if the old port has something else on it now', () => {
    const [s] = find(wired, { 1: 1, 2: 2, 3: 9, 7: 3, 4: 4 }, { links: [seenLink(CORE_HOST.key, 7, keyOf(mac(3)), { confidence: 'certain', because: 'The switch hears it announce itself on port 7' })] });
    expect(s).toMatchObject({ kind: 'moved', confidence: 'certain', because: ['The switch hears it announce itself on port 7', 'Core switch port 3 sees something else'] });
  });
});

describe('several that moved together', () => {
  it('makes one finding of two that swapped', () => {
    const [s, ...more] = find(wired, { 1: 2, 2: 1, 3: 3, 4: 4 });
    expect(more).toEqual([]);
    expect(s).toMatchObject({ title: 'Till 1 and Till 2 have swapped ports', about: { type: 'device', id: 'till-1' } });
    expect(s.detail).toBe('Till 1 was on Core switch port 1 and is now on Core switch port 2. Till 2 was on Core switch port 2 and is now on Core switch port 1. The leads keep everything else written about them.');
    expect(settle(wired, { 1: 2, 2: 1, 3: 3, 4: 4 })).toMatchObject({ 'till-1': 'sw/lan-2', 'till-2': 'sw/lan-1', 'till-3': 'sw/lan-3' });
  });
  it('sorts out three that went round in a circle, and a row that shuffled along', () => {
    expect(find(wired, { 1: 3, 2: 1, 3: 2, 4: 4 }).map((s) => s.title)).toEqual(['Till 1, Till 2 and Till 3 have moved to different ports']);
    expect(settle(wired, { 1: 3, 2: 1, 3: 2, 4: 4 })).toEqual({ 'till-1': 'sw/lan-2', 'till-2': 'sw/lan-3', 'till-3': 'sw/lan-1', 'till-4': 'sw/lan-4' });
    expect(find(wired, { 2: 1, 3: 2, 4: 3, 5: 4 })).toHaveLength(1);
    expect(settle(wired, { 2: 1, 3: 2, 4: 3, 5: 4 })).toEqual({ 'till-1': 'sw/lan-2', 'till-2': 'sw/lan-3', 'till-3': 'sw/lan-4', 'till-4': 'sw/lan-5' });
  });
  it('sees through a swap with gear that passes traffic on', () => {
    const ap = device('ap', 'access-point', { name: 'Bar access point', mac: mac(5) });
    const site = siteOf([CORE, ap, till(1)], { cables: [cord('sw/lan-1', 'ap/lan-1'), cord('sw/lan-2', 'till-1/lan-1')] });
    expect(find(site, { 1: 1, 2: 5 }).map((s) => s.title)).toEqual(['Bar access point and Till 1 have swapped ports']);
    expect(settle(site, { 1: 1, 2: 5 })['till-1']).toBe('sw/lan-1');
    expect(find(site, { 1: 1, 7: [5, 8, 9] }).map((s) => s.title)).toEqual(['Till 1 has moved to Core switch port 1']);
    // While nobody can say where the access point is, the till may only be behind it.
    expect(find(site, { 1: 1 })).toEqual([]);
    // It has two leads to this switch, and seeing it on one says nothing about the other.
    const t = site.templates['gen-ap'];
    const two = { ...site, cables: [...site.cables, cord('sw/lan-3', 'ap/lan-2')], templates: { ...site.templates, 'gen-ap': { ...t, groups: t.groups.map((g) => ({ ...g, count: 2 })) } } };
    expect(find(two, { 1: 1, 7: 5 }).map((s) => [s.title, s.ops.length])).toEqual([['Bar access point has moved to Core switch port 7', 0]]);
  });
  it('keeps moves that have nothing to do with each other apart', () => {
    const found = find(wired, { 7: 1, 8: 2, 3: 3, 4: 4 });
    expect(found.map((s) => s.title)).toEqual(['Till 1 has moved to Core switch port 7', 'Till 2 has moved to Core switch port 8']);
    expect(settle(wired, { 7: 1, 8: 2, 3: 3, 4: 4 })).toMatchObject({ 'till-1': 'sw/lan-7', 'till-2': 'sw/lan-8' });
  });
  it('gives a swap one id whichever way it is read', () => {
    const other = { ...wired, devices: [...wired.devices].reverse(), cables: [...wired.cables].reverse() };
    expect(find(wired, { 1: 2, 2: 1, 3: 3, 4: 4 })[0].id).toBe(find(other, { 1: 2, 2: 1, 3: 3, 4: 4 })[0].id);
  });
});

describe('when one press cannot put it right', () => {
  const stuck = (site: Site, core: Seen, p: Partial<SiteLive> = {}): string => {
    const found = find(site, core, p).filter((s) => s.kind === 'moved');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ ops: [], action: '' });
    return found[0].detail;
  };
  const isOff = (n: number, site: Site): Partial<SiteLive> => ({ hosts: hostsFor(site).map((h) => ({ ...h, online: h.mac !== mac(n) })) });
  it('says what is in the way', () => {
    expect(stuck(wired, { 1: 1, 2: 2, 4: 3 }, isOff(4, wired))).toContain('The record has Till 4 in that port, and it has gone quiet. Sort that one out first.');
    expect(stuck(wired, { 1: 1, 2: 2, 4: 3 })).toContain('The record has Till 4 in that port, and no switch can say where it is now. Sort that one out first.');
    const loose = { ...wired, cables: [...wired.cables, cord('sw/lan-7', 'Behind the bar')] };
    expect(stuck(loose, { 1: 1, 2: 2, 7: 3, 4: 4 })).toContain('The record already has a lead in that port, which stops at “Behind the bar”. Either Till 3 is plugged in at the end of that one now, or its own lead was moved. Follow it to see which.');
  });
  it('does not guess which of two cables moved', () => {
    const site = siteOf([CORE, device('files', 'storage', { name: 'File store', mac: mac(1), templateId: 'gen-storage' })], { cables: [cord('sw/lan-1', 'files/lan-1'), cord('sw/lan-2', 'files/lan-2')] });
    expect(stuck(site, { 9: 1 })).toContain('File store has more than one cable in the record and there is no telling from here which one moved, so follow them and change the right one.');
  });
  it('knows that something moved from behind a phone has a cable of its own to follow', () => {
    const site = siteOf([CORE, device('phone', 'phone', { name: 'Desk phone', mac: mac(5) }), till(3)], { cables: [cord('sw/lan-1', 'phone/lan-1'), cord('phone/pc-1', 'till-3/lan-1')] });
    const found = find(site, { 1: 5, 7: 3 });
    expect(found.map((s) => [s.kind, s.ops])).toEqual([['moved', []]]);
    expect(found[0].detail).toContain('The record has it plugged in behind Desk phone, so follow its cable to see what changed.');
  });

  const racked = (rackId: string, u: number): Place => ({ type: 'rack', rackId, u, offset: 0, side: 'front' });
  const shed = (place?: Place): Device => device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(201), ...(place && { place }) });
  const onShed = (site: Site, seen: Seen, core: Seen = {}): Partial<SiteLive> => ({ hosts: hostsFor(site), switches: [view(CORE_HOST.key, ports(core)), view(keyOf(mac(201)), ports(seen, 8))] });
  it('moves a lead to another switch in the same rack, but not to one across the yard', () => {
    const racks = [makeRack({ id: 'a', name: 'Rack A' }), makeRack({ id: 'b', name: 'Rack B' })];
    const near = siteOf([{ ...CORE, place: racked('a', 10) }, shed(racked('a', 5)), till(3)], { racks, cables: [cord('sw/lan-3', 'till-3/lan-1')] });
    expect(settle(near, {}, onShed(near, { 2: 3 }))['till-3']).toBe('shed/lan-2');
    const far = siteOf([{ ...CORE, place: racked('a', 10) }, shed(racked('b', 5)), till(3)], { racks, cables: [cord('sw/lan-3', 'till-3/lan-1')] });
    expect(stuck(far, {}, onShed(far, { 2: 3 }))).toContain('Shed switch is nowhere near Core switch, so Till 3 itself has probably been moved. Follow its cable and write down where it goes now.');
  });
  it('knows that a plug-in fibre port and a copper one never share a cable', () => {
    const site = siteOf([CORE, shed()], { cables: [cord('sw/sfp-1', 'shed/lan-8')] });
    const p = { hosts: hostsFor(site), switches: [view(CORE_HOST.key, [...ports({ 9: 201 }), port(49, { kind: 'sfp', number: 49, maxSpeed: 10000 })])] };
    expect(find(site, {}, p)[0].detail).toContain('It can’t be the same cable, so follow the new one and write it down.');
  });
});

describe('a cable between two switches', () => {
  const site = siteOf([CORE, device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(201) })], { cables: [cord('Internet: fibre', 'sw/lan-12'), cord('sw/lan-1', 'shed/lan-1', { label: 'UP-1' })] });
  const now = (core: number, shed: number): Partial<SiteLive> => ({
    hosts: hostsFor(site), switches: [view(CORE_HOST.key, ports({ [core]: 201, 12: [] })), view(keyOf(mac(201)), ports({ [shed]: 200 }, 8))],
    links: [seenLink(CORE_HOST.key, core, keyOf(mac(201)), { confidence: 'certain' }), seenLink(keyOf(mac(201)), shed, CORE_HOST.key, { confidence: 'certain' })],
  });
  it('is one finding, whichever end was moved, and is about the lead because the switches have not moved', () => {
    expect(find(site, {}, now(1, 1))).toEqual([]);
    const say = (core: number, shed: number): string[] => find(site, {}, now(core, shed)).map((s) => `${s.title}. ${s.detail}`);
    expect(say(9, 1)).toEqual(['The lead to Shed switch has moved to Core switch port 9. The record has it on Core switch port 1. The lead keeps everything else written about it.']);
    expect(say(1, 8)).toEqual(['The lead to Core switch has moved to Shed switch port 8. The record has it on Shed switch port 1. The lead keeps everything else written about it.']);
  });
  it('moves both ends when both were', () => {
    const found = find(site, {}, now(9, 8));
    expect(found).toHaveLength(1);
    const after = sayYes(site, found);
    expect(after.cables[1]).toMatchObject({ label: 'UP-1', a: { deviceId: 'sw', portId: 'lan-9' }, b: { deviceId: 'shed', portId: 'lan-8' } });
    expect(find(after, {}, now(9, 8))).toEqual([]);
  });
});
