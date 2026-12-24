import { describe, expect, it } from 'vitest';
import { demoLive } from '../demo/live.ts';
import { demoSite } from '../demo/site.ts';
import { makeRack } from '../make.ts';
import type { Cable, Device, Host, Site, SiteLive } from '../schema.ts';
import { handover } from './handover.ts';
import { AT, CORE, CORE_HOST, cord, device, host, hostsFor, keyOf, live, mac, port, scanned, siteOf, view } from './test-kit.ts';
import type { Sentence } from './types.ts';

/** Written in the reader's own time zone, like the note itself. */
const at = (day: number, h = 12, min = 0): string => new Date(2026, 11, day, h, min).toISOString();
const now = at(23, 16, 30);
const today = { ...scanned()!, startedAt: now, finishedAt: now };

/** As it reads, with links in square brackets. */
const words = (s: Sentence): string => s.parts.map((p) => (typeof p === 'string' ? p : `[${p.text}]`)).join('');
const read = (site: Site, l: Partial<SiteLive>, when = now): string[] => handover(site, live({ lastScan: today, ...l }), when).map(words);
const first = (site: Site, l: Partial<SiteLive>, when = now): string => read(site, l, when)[0];

const till = (n: number, p: Partial<Device> = {}): Device => device(`till-${n}`, 'till', { name: `Till ${n}`, mac: mac(n), ip: `10.20.0.${n}`, watch: true, ...p });
/** A host for each till, silent since then for the ones listed. */
const tills = (site: Site, off: Record<string, string> = {}): Host[] => hostsFor(site).map((h) => {
  const d = site.devices.find((x) => x.mac === h.mac);
  return d && off[d.id] ? { ...h, online: false, lastSeen: off[d.id] } : { ...h, lastSeen: now };
});
const three = siteOf([till(1), till(2), till(3)]);

describe('a site with nothing in it yet', () => {
  it('says so, and what a scan is for', () => {
    expect(read(siteOf([], { racks: [makeRack({ id: 'a', name: 'Rack A' })] }), { lastScan: null })).toEqual([
      'There is nothing in [Rack A] yet.', 'The network hasn’t been scanned either. A scan finds what is there, so nobody has to type it all in.',
    ]);
    expect(first(siteOf([]), { lastScan: null })).toBe('Nothing has been written down for this site yet.');
    expect(first(siteOf([], { racks: [makeRack({ id: 'a', name: 'Rack A' }), makeRack({ id: 'b', name: 'Rack B' })] }), { lastScan: null })).toBe('There is nothing in the racks yet.');
  });
  it('says what the first scan found', () => {
    const hosts = [host({ mac: mac(1) }), host({ mac: mac(2) }), host({ mac: mac(3), online: false }), host({ mac: mac(4) })];
    expect(read(siteOf([]), { hosts, hidden: [keyOf(mac(4))] })[1]).toBe('The last scan found 2 things on the network, ready to go into the record.');
    expect(read(siteOf([]), { hosts: hosts.slice(0, 1) })[1]).toBe('The last scan found 1 thing on the network, ready to go into the record.');
    expect(read(siteOf([]), {})[1]).toBe('The last scan saw nothing at all, so check the connection of the computer that ran it.');
  });
});

describe('whether things on watch are answering', () => {
  it('starts with good news when there is some', () => {
    const [s] = handover(three, live({ hosts: tills(three), lastScan: today }), now);
    expect([s.tone, words(s)]).toEqual(['good', 'Everything on watch is answering.']);
  });
  it('names what is quiet, and since when', () => {
    const one = handover(three, live({ hosts: tills(three, { 'till-3': at(23, 14, 14) }), lastScan: today }), now)[0];
    expect([one.tone, words(one)]).toEqual(['fault', 'Everything on watch is answering except [Till 3], quiet since 2:14 pm.']);
    expect(one.parts[1]).toEqual({ text: 'Till 3', to: { type: 'device', id: 'till-3' } });
    expect(first(three, { hosts: tills(three, { 'till-2': at(22), 'till-3': at(22, 9) }) })).toBe('Everything on watch is answering except [Till 2] and [Till 3], both quiet since yesterday.');
    expect(first(three, { hosts: tills(three, { 'till-2': at(23, 9), 'till-3': at(21) }) })).toBe('Everything on watch is answering except [Till 2] and [Till 3], the first of them quiet since Monday.');
  });
  it('keeps a long list short', () => {
    const many = siteOf([1, 2, 3, 4, 5, 6].map((n) => till(n)));
    expect(first(many, { hosts: tills(many, Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`till-${n}`, at(3)]))) }))
      .toBe('Everything on watch is answering except [Till 1], [Till 2] and 3 more, all quiet since 3 December.');
  });
  it('points out things no scan has ever seen, and things that come and go', () => {
    const tablet = device('ipad', 'mobile', { name: 'Bar tablet', mac: mac(9), watch: true });
    const site = siteOf([till(1), till(2), till(3, { mac: '', ip: '' }), tablet]);
    const hosts = tills(site, { 'till-2': at(23, 14, 14), ipad: at(20) });
    expect(first(site, { hosts })).toBe('Everything on watch is answering except [Till 2], quiet since 2:14 pm, [Till 3], which no scan has seen yet, and [Bar tablet], which comes and goes.');
    expect(first(site, { hosts: tills(site) })).toBe('Everything on watch is answering except [Till 3], which no scan has seen yet.');
    expect(handover(siteOf([till(1), tablet]), live({ hosts, lastScan: today }), now)[0]).toMatchObject({ tone: 'good', parts: ['Everything on watch is answering except ', { text: 'Bar tablet' }, ', which comes and goes.'] });
  });
  it('believes the record over the scan about what is worth watching', () => {
    const hosts = tills(three, { 'till-3': at(23, 14, 14) }).map((h) => ({ ...h, kind: 'mobile' as const }));
    expect(first(three, { hosts })).toContain('except [Till 3], quiet since 2:14 pm');
  });
  it('has words for a single thing on watch', () => {
    const site = siteOf([till(1), till(2, { watch: false })]);
    expect(first(site, { hosts: tills(site) })).toBe('[Till 1] is the only thing on watch, and it is answering.');
    expect(first(site, { hosts: tills(site, { 'till-1': at(22) }) })).toBe('[Till 1] is the only thing on watch, and it has been quiet since yesterday.');
    expect(first(site, { hosts: tills(site).slice(1) })).toBe('[Till 1] is the only thing on watch, and no scan has seen it yet.');
    const tablet = siteOf([device('ipad', 'mobile', { name: 'Bar tablet', mac: mac(1), watch: true })]);
    expect(first(tablet, { hosts: [host({ mac: mac(1), online: false }), host({ mac: mac(2) })] })).toBe('[Bar tablet] is the only thing on watch, and it isn’t on the network just now.');
  });
  it('has words for when none of them answer', () => {
    const others = host({ mac: mac(50), lastSeen: now });
    expect(first(three, { hosts: [others, ...tills(three, { 'till-1': at(22), 'till-2': at(22), 'till-3': at(22) })] })).toBe('Nothing on watch is answering. [Till 1], [Till 2] and [Till 3] have been quiet since yesterday.');
    expect(first(three, { hosts: [others, ...tills(three, { 'till-1': at(23, 9), 'till-2': at(23, 9, 5), 'till-3': at(23, 10) })] })).toBe('Nothing on watch is answering. [Till 1], [Till 2] and [Till 3] have gone quiet, the first of them at 9:00 am.');
    const mixed = read(three, { hosts: [others, ...tills(three, { 'till-1': at(21) }).slice(0, 1)] });
    expect(mixed.slice(0, 2)).toEqual(['Nothing on watch is answering. [Till 1] has been quiet since Monday.', '[Till 2] and [Till 3] are on watch, but no scan has seen them yet.']);
  });
  it('says when nothing is on watch, and counts what answers instead', () => {
    const site = siteOf([till(1, { watch: false }), till(2, { watch: false }), till(3, { watch: false }), device('panel', 'patch-panel')]);
    const nobody = ' Nothing is on watch, so nobody will be told when that changes.';
    expect(first(site, { hosts: tills(site) })).toBe(`3 recorded devices are answering.${nobody}`);
    expect(first(site, { hosts: tills(site, { 'till-3': at(22) }) })).toBe(`2 recorded devices are answering, and 1 has gone quiet.${nobody}`);
    expect(first(site, { hosts: tills(site, { 'till-1': at(22), 'till-2': at(22) }) })).toBe(`1 recorded device is answering, and 2 have gone quiet.${nobody}`);
    expect(first(site, { hosts: [host({ mac: mac(50) })] })).toBe(`Nothing in the record has turned up in a scan yet.${nobody}`);
  });
  it('does not claim to know what is on watch on a page opened with a code', () => {
    const site = siteOf([till(1, { watch: false }), till(2, { watch: false })]);
    expect(first(site, { hosts: tills(site), lastScan: { ...today, vantage: { ...today.vantage, targets: [] } } })).toBe('2 recorded devices are answering.');
  });
  it('is honest about how old the news is', () => {
    const hosts = tills(three);
    expect(first(three, { hosts, lastScan: { ...today, finishedAt: at(22) } })).toBe('At the last scan, yesterday, everything on watch was answering.');
    expect(first(three, { hosts, lastScan: { ...today, finishedAt: at(20) } })).toBe('At the last scan, on Sunday, everything on watch was answering.');
    expect(first(three, { hosts, lastScan: { ...today, finishedAt: at(1) } })).toBe('At the last scan, on 1 December, everything on watch was answering.');
  });
  it('says when there has been no scan, or the last one saw nothing', () => {
    expect(read(three, { lastScan: null })).toEqual(['This network hasn’t been scanned yet, so there is no telling what is answering.', 'The record has 3 devices but no cables yet, so there is nothing to follow.']);
    expect(first(three, { hosts: tills(three, { 'till-1': at(3), 'till-2': at(3), 'till-3': at(3) }) })).toBe('The last scan saw nothing at all, so check the connection of the computer that ran it.');
  });
});

describe('when something that carries traffic goes quiet', () => {
  const behind = (n: number, p: Partial<Device> = {}): Site => siteOf([
    { ...CORE, watch: true, ...p }, ...Array.from({ length: n }, (_, i) => till(i + 1)), device('files', 'server', { mac: mac(100), watch: true }),
  ], { cables: [cord('Internet: fibre', 'sw/lan-48'), ...Array.from({ length: n }, (_, i) => cord(`sw/lan-${i + 1}`, `till-${i + 1}/lan-1`))] });
  const off = (n: number, when = at(23, 14, 14)): Record<string, string> => Object.fromEntries(['sw', ...Array.from({ length: n }, (_, i) => `till-${i + 1}`)].map((id) => [id, when]));
  it('leads with that, and says how much went with it', () => {
    const [a, b] = read(behind(5), { hosts: tills(behind(5), off(5)) });
    expect(a).toBe('[Core switch] has been quiet since 2:14 pm, and so have 5 things behind it.');
    expect(b).toBe('Everything else on watch is answering.');
    expect(first(behind(2), { hosts: tills(behind(2), off(2)) })).toBe('[Core switch] has been quiet since 2:14 pm, and so have [Till 1] and [Till 2] behind it.');
    expect(first(behind(1), { hosts: tills(behind(1), off(1)) })).toBe('[Core switch] has been quiet since 2:14 pm, and so has [Till 1] behind it.');
  });
  it('names a switch that never answers for itself', () => {
    const site = siteOf([{ ...CORE, watch: true }, device('mini', 'switch', { name: 'Bar switch', templateId: 'gen-switch-8' }), till(1), till(2), till(3)],
      { cables: [cord('Internet: fibre', 'sw/lan-48'), cord('sw/lan-1', 'mini/lan-8'), ...[1, 2, 3].map((n) => cord(`mini/lan-${n}`, `till-${n}/lan-1`))] });
    const say = (off: Record<string, string>): string => first(site, { hosts: tills(site, off) });
    expect(say({ 'till-1': at(22), 'till-2': at(22), 'till-3': at(22) })).toBe('Three things behind [Bar switch] have been quiet since yesterday. Start there.');
    expect(say({ 'till-1': at(22), 'till-2': at(21), 'till-3': at(22) })).toBe('Three things behind [Bar switch] have gone quiet, the first of them on Monday. Start there.');
  });
  it('sums up when there are several', () => {
    const pair = (n: number): { devices: Device[]; cables: Cable[] } => ({
      devices: [device(`sw${n}`, 'switch', { name: `Switch ${n}`, mac: mac(200 + n), watch: true }), till(n), till(n + 10)],
      cables: [cord(`fw/lan-${n}`, `sw${n}/lan-8`), cord(`sw${n}/lan-1`, `till-${n}/lan-1`), cord(`sw${n}/lan-2`, `till-${n + 10}/lan-1`)],
    });
    const parts = [1, 2, 3].map(pair);
    const site = siteOf([device('fw', 'firewall', { mac: mac(250), watch: true }), ...parts.flatMap((p) => p.devices)], { cables: [cord('Internet: fibre', 'fw/wan-1'), ...parts.flatMap((p) => p.cables)] });
    const quiet = Object.fromEntries(parts.flatMap((p) => p.devices).map((d) => [d.id, at(22)]));
    expect(read(site, { hosts: tills(site, quiet) }).slice(0, 2)).toEqual(['[Switch 1], [Switch 2] and [Switch 3] have gone quiet, and so have 6 things behind them.', 'Everything else on watch is answering.']);
  });
});

describe('when it is the power that went', () => {
  const site = siteOf([
    device('fw', 'router', { name: 'Router', templateId: 'gen-router', mac: mac(50), watch: true }), device('strip', 'pdu', { name: 'Shed strip' }),
    ...[1, 2].map((n) => device(`sw${n}`, 'switch', { name: `Switch ${n}`, templateId: 'gen-switch-8', mac: mac(200 + n), watch: true })), till(1), till(2), till(3),
  ], { cables: [
    cord('Internet: fibre', 'fw/wan-1'), ...[1, 2].flatMap((n) => [cord(`fw/lan-${n}`, `sw${n}/lan-8`), cord(`strip/out-${n}`, `sw${n}/dc-1`)]), ...[1, 2, 3].map((n) => cord(`sw1/lan-${n}`, `till-${n}/lan-1`)),
  ] });
  const say = (ids: string[], when = at(23, 14, 14)): string[] => read(site, { hosts: tills(site, Object.fromEntries(ids.map((id) => [id, when]))) });
  it('says so once, for all of it', () => {
    const [a, b] = say(['sw1', 'sw2', 'till-1', 'till-2', 'till-3']);
    expect(a).toBe('Everything on [Shed strip] has been quiet since 2:14 pm, and so have 3 things behind it. Start there.');
    expect(b).toBe('Everything else on watch is answering.');
  });
  it('has nothing to add when nothing was behind it', () => {
    const bare = { ...site, cables: site.cables.filter((c) => !c.id.startsWith('sw1-lan')) };
    expect(first(bare, { hosts: tills(bare, { sw1: at(22), sw2: at(22) }) })).toBe('Everything on [Shed strip] has been quiet since yesterday. Start there.');
  });
});

describe('what the network and the record disagree about', () => {
  /** Three tills recorded on ports 1 to 3, seen on whichever ports are given. */
  const wired = siteOf([CORE, till(1), till(2), till(3)], { cables: [1, 2, 3].map((n) => cord(`sw/lan-${n}`, `till-${n}/lan-1`)) });
  const seen = (ports: Record<number, number>, p: Partial<SiteLive> = {}): Partial<SiteLive> =>
    ({ hosts: tills(wired), switches: [view(CORE_HOST.key, Array.from({ length: 12 }, (_, i) => port(i + 1, { up: ports[i + 1] !== undefined, macs: ports[i + 1] ? [mac(ports[i + 1])] : [] })))], ...p });
  it('says what has moved', () => {
    expect(read(wired, seen({ 1: 1, 2: 2, 7: 3 }))[1]).toBe('[Till 3] has moved to Core switch port 7, and the record doesn’t know yet.');
    expect(read(wired, seen({ 1: 1, 7: 2, 8: 3 }))[1]).toBe('Two things aren’t plugged in where the record says: [Till 2] and [Till 3].');
    expect(read(wired, seen({ 1: 1, 2: 2, 3: 3 })).some((s) => /record says|moved/.test(s))).toBe(false);
  });
  it('says what is linked too slowly, naming the thing rather than the port', () => {
    const slow = (...n: number[]): Partial<SiteLive> => ({ hosts: tills(wired), switches: [view(CORE_HOST.key, [1, 2, 3].map((i) => port(i, { up: true, macs: [mac(i)], speed: n.includes(i) ? 100 : 1000 })))] });
    expect(read(wired, slow(2))[1]).toBe('[Till 2] is linked at only 100 Mb, slower than it should be.');
    expect(read(wired, slow(1, 2, 3))[1]).toBe('Three things are linked slower than they should be: [Till 1], [Till 2] and [Till 3].');
  });
  it('says what has joined', () => {
    const joined = (n: number): string => read(three, { hosts: [...tills(three), ...Array.from({ length: n }, (_, i) => host({ mac: mac(60 + i), name: `sensor-${i + 1}`, kind: 'sensor' }))] })[1];
    expect([joined(1), joined(2), joined(3), joined(4), joined(12)]).toEqual([
      'One device has joined that isn’t in the record: [sensor-1].', 'Two devices have joined that aren’t in the record: [sensor-1] and [sensor-2].',
      'Three devices have joined that aren’t in the record: [sensor-1], [sensor-2] and [sensor-3].', 'Four things on the network aren’t in the record yet.', '12 things on the network aren’t in the record yet.',
    ]);
    const [, s] = handover(three, live({ hosts: [...tills(three), host({ mac: mac(60), name: 'sensor-1', kind: 'sensor' })], lastScan: today }), now);
    expect(s).toEqual({ tone: 'look', parts: ['One device has joined that isn’t in the record: ', { text: 'sensor-1', to: { type: 'host', key: keyOf(mac(60)) } }, '.'] });
  });
  it('does not bring up what somebody has already said no to', () => {
    const id = 'new-device:' + keyOf(mac(60));
    expect(read(three, { hosts: [...tills(three), host({ mac: mac(60), name: 'sensor-1', kind: 'sensor' })], dismissed: [id] }).join(' ')).not.toContain('sensor-1');
  });
});

describe('what somebody wrote down', () => {
  const say = (site: Site): string[] => read(site, { hosts: tills(site) }).slice(1, -1);
  it('passes on what is flagged, in their own words', () => {
    expect(say(siteOf([till(1), till(2, { status: 'flagged', flag: 'Smells hot' })]))).toEqual(['[Till 2] is flagged: “Smells hot”']);
    expect(say(siteOf([till(1), till(2, { status: 'flagged' })]))).toEqual(['[Till 2] is flagged, but nobody wrote down why.']);
    expect(say(siteOf([till(1, { status: 'flagged' }), till(2, { status: 'flagged' })]))).toEqual(['Two things are flagged: [Till 1] and [Till 2].']);
  });
  it('counts a flagged cable once, however many pieces it is in', () => {
    const run = (p: Partial<Cable>, q: Partial<Cable>, d: Partial<Device> = {}): Site => siteOf([till(1, d), device('panel', 'patch-panel', { name: 'Panel 1' })], { cables: [cord('panel/p-1/back', 'till-1/lan-1', p), cord('Internet: fibre', 'panel/p-1', q)] });
    const flagged = { status: 'flagged' as const, flag: 'Nicked by the door' };
    expect(say(run(flagged, flagged))).toEqual(['[The cable from Panel 1 port 1] is flagged: “Nicked by the door”']);
    expect(say(run({ ...flagged, label: 'A-01' }, {}))).toEqual(['[Cable A-01] is flagged: “Nicked by the door”']);
    expect(say(run(flagged, {}, { status: 'flagged', flag: 'Slow' }))).toEqual(['[Till 1] is flagged: “Slow”']);
  });
  it('ends with how much of the record can be trusted', () => {
    const last = (site: Site): string | undefined => read(site, { hosts: tills(site) }).at(-1);
    const cables = [cord('panel/p-1/back', 'till-1/lan-1')];
    const panel = device('panel', 'patch-panel');
    expect(last(siteOf([till(1), panel], { cables }))).toBe('The record has 2 devices and 1 cable, all confirmed.');
    expect(last(siteOf([till(1, { status: 'to-confirm' }), panel], { cables }))).toBe('Some of the record still needs confirming: [1 device].');
    expect(last(siteOf([till(1, { status: 'to-confirm' }), panel], { cables: cables.map((c) => ({ ...c, status: 'to-confirm' as const })) }))).toBe('Some of the record still needs confirming: [1 device] and [1 cable].');
    expect(last(siteOf([till(1, { status: 'flagged' }), panel], { cables }))).toBe('The record has 2 devices and 1 cable.');
    // Each number leads to the list it counts.
    const unsure = siteOf([till(1, { status: 'to-confirm' }), panel], { cables: cables.map((c) => ({ ...c, status: 'to-confirm' as const })) });
    expect(handover(unsure, live({ lastScan: today, hosts: tills(unsure) }), now).at(-1)?.parts).toEqual(['Some of the record still needs confirming: ', { text: '1 device', list: 'devices' }, ' and ', { text: '1 cable', list: 'cables' }, '.']);
  });
});

describe('the switches', () => {
  const small = (n: number, p: Partial<Device> = {}): Device => device(`s${n}`, 'switch', { name: `Switch ${n}`, templateId: 'gen-switch-8', mac: mac(200 + n), ...p });
  const say = (devices: Device[], p: Partial<SiteLive> = {}, cables: Cable[] = []): string[] => { const site = siteOf(devices, { cables }); return read(site, { hosts: tills(site), ...p }).slice(1, -1); };
  it('says when none of them have been asked', () => {
    expect(say([small(1)])[0]).toBe('[Switch 1] hasn’t said what is plugged into it. Save its login, and the next scan will ask.');
    expect(say([small(1), small(2)])[0]).toBe('None of the switches have said what is plugged into them. Save their logins, and the next scan will ask.');
    expect(say([small(1), small(2)], { switches: [view(keyOf(mac(201)), [port(1)])] }).join(' ')).not.toContain('login');
  });
  it('says how much room is left', () => {
    const spare = (devices: Device[], cables: Cable[] = []): string | undefined => say(devices, {}, cables).at(-1);
    expect(spare([small(1)])).toBe('[Switch 1] has 8 free ports.');
    expect(spare([small(1, { templateId: 'gen-switch-8-poe' })])).toMatch(/^\[Switch 1\] has \d+ free ports, (all|\d+) with PoE\.$/);
    expect(spare([small(1), small(2)])).toBe('There are 16 free ports: 8 on [Switch 1] and 8 on [Switch 2].');
    expect(spare([1, 2, 3, 4].map((n) => small(n)))).toBe('There are 32 free ports across 4 switches, the most on [Switch 1].');
    const full = (n: number, but = 0): Cable[] => Array.from({ length: 8 - but }, (_, i) => cord(`s${n}/lan-${i + 1}`, `Somewhere ${n} ${i}`));
    expect(spare([small(1)], full(1))).toBe('[Switch 1] has no free ports left.');
    expect(spare([small(1)], full(1, 1))).toBe('[Switch 1] has 1 free port.');
    expect(spare([small(1), small(2)], [...full(1), ...full(2)])).toBe('None of the switches has a free port left.');
    expect(spare([small(1), small(2)], [...full(1), ...full(2, 1)])).toBe('There is 1 free port: 1 on [Switch 2] and none on [Switch 1].');
  });
});

describe('the sample brewery', () => {
  it('reads like a note from one technician to the next', () => {
    const when = at(23, 16, 30);
    expect(handover(demoSite(), demoLive(when), when).map(words)).toEqual([
      'Everything on watch is answering except [Till 3], quiet since 2:29 pm.',
      '[Office printer] has moved to Office switch port 7, and the record doesn’t know yet.',
      '[Accounts computer] is linked at only 100 Mb, slower than it should be.',
      'One device has joined that isn’t in the record: [Barrel room sensor].',
      '[Car park camera] is flagged: “Drops out when it rains. Check the pole joint.”',
      'There are 61 free ports, all with PoE: 25 on [Core switch], 19 on [Packaging switch] and 17 on [Office switch].',
    ]);
  });
  it('does not change what it was given', () => {
    const [site, l] = [demoSite(), demoLive(AT)];
    const before = JSON.stringify([site, l]);
    handover(site, l, AT);
    expect(JSON.stringify([site, l])).toBe(before);
  });
});
