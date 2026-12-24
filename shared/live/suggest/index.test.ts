import { describe, expect, it } from 'vitest';
import type { Site, SiteLive } from '../../schema.ts';
import { recordedFarEnd } from '../paths.ts';
import { CORE, CORE_HOST, cord, device, host, hostsFor, keyOf, live, mac, port, sayYes, scanned, siteOf, view } from '../test-kit.ts';
import { suggestions, turnedDown } from './index.ts';

const till = (n: number, p = {}) => device(`till-${n}`, 'till', { name: `Till ${n}`, mac: mac(n), ip: `10.20.0.${n}`, hostname: `till-${n}`, watch: true, ...p });
const core = { ...CORE, hostname: 'sbc-core', watch: true };
/** A bit of everything: Till 2 and Till 10 are quiet, Till 3 has moved, Till 4 is slow, a hub has joined, a cable nobody recorded, and Till 5 has no address written down. */
const site: Site = siteOf([core, till(1), till(2), till(3), till(4), till(5, { ip: '' }), till(6), till(10)], { cables: [1, 2, 3, 4, 5, 10].map((n) => cord(`sw/lan-${n}`, `till-${n}/lan-1`)) });
const now: SiteLive = live({
  hosts: [...hostsFor(site).map((h) => (['10.20.0.2', '10.20.0.10'].includes(h.ips[0]) && h.mac !== mac(200) ? { ...h, online: false } : h.mac === mac(5) ? { ...h, ips: ['10.20.0.5'] } : h)), host({ mac: mac(60), ips: ['10.20.0.60'], name: 'hub', kind: 'sensor' })],
  switches: [view(CORE_HOST.key, [[1, 1], [2], [3], [4, 4, 100], [5, 5], [6, 6], [7, 3], [9, 60], [10]].map(([n, seen, speed]) => port(n, { up: seen !== undefined, macs: seen ? [mac(seen)] : [], ...(speed && { speed }) })))],
  lastScan: scanned(),
});
const titles = (l: SiteLive): string[] => suggestions(site, l).map((s) => s.title);

describe('everything worth a person’s attention', () => {
  it('puts faults first, then things to look at, then tidying up, and surer things before guesses', () => {
    expect(titles(now)).toEqual([
      'Till 2 has stopped answering', 'Till 10 has stopped answering',
      'hub is on the network but not in the record', 'Till 3 has moved to Core switch port 7', 'Till 4 is linked at only 100 Mb',
      'The network can fill in blanks for Till 5', 'Till 6 is plugged into Core switch port 6',
    ]);
  });
  it('puts the outage that took the most with it first', () => {
    const bar = device('bar', 'switch', { name: 'Zed switch', templateId: 'gen-switch-8', mac: mac(70), watch: true });
    const s = siteOf([core, bar, till(1), till(2), till(3)], { cables: [cord('Internet: fibre', 'sw/lan-48'), cord('sw/lan-1', 'bar/lan-8'), cord('bar/lan-1', 'till-1/lan-1'), cord('bar/lan-2', 'till-2/lan-1'), cord('sw/lan-3', 'till-3/lan-1')] });
    const quiet = live({ hosts: hostsFor(s).map((h) => ({ ...h, online: h.mac === mac(200) })), lastScan: scanned() });
    expect(suggestions(s, quiet).map((x) => x.title)).toEqual(['Zed switch has stopped answering', 'Till 3 has stopped answering']);
  });
  it('puts the power strip that took the most with it first', () => {
    const on = [1, 2, 3, 4].map((n) => device(`sw${n}`, 'switch', { name: `Switch ${n}`, templateId: 'gen-switch-8', mac: mac(70 + n), watch: true }));
    const s = siteOf([core, ...on, device('a', 'pdu', { name: 'Attic strip' }), device('z', 'pdu', { name: 'Zed strip' }), till(1), till(2)], { cables: [
      cord('Internet: fibre', 'sw/lan-48'), ...[1, 2, 3, 4].flatMap((n) => [cord(`sw/lan-${n}`, `sw${n}/lan-8`), cord(`${n < 3 ? 'a' : 'z'}/out-${n}`, `sw${n}/dc-1`)]), cord('sw3/lan-1', 'till-1/lan-1'), cord('sw4/lan-1', 'till-2/lan-1'),
    ] });
    const quiet = live({ hosts: hostsFor(s).map((h) => ({ ...h, online: h.mac === mac(200) })), lastScan: scanned() });
    expect(suggestions(s, quiet).map((x) => x.title)).toEqual(['Everything on Zed strip has stopped answering', 'Everything on Attic strip has stopped answering']);
  });
  it('takes no for an answer, and leaves everything else as it was', () => {
    for (const s of suggestions(site, now)) expect(suggestions(site, { ...now, dismissed: [s.id] })).toEqual(suggestions(site, now).filter((x) => x.id !== s.id));
    expect(suggestions(site, { ...now, dismissed: suggestions(site, now).map((s) => s.id) })).toEqual([]);
  });
  it('gives each finding the same id after the next scan, whatever order things come back in', () => {
    const later = { ...now, hosts: [...now.hosts].reverse().map((h) => ({ ...h, rtt: 3, lastSeen: h.online ? '2026-12-23T05:00:00.000Z' : h.lastSeen })), lastScan: { ...scanned()!, id: 'scan-2' } };
    expect(suggestions(site, later).map((s) => s.id)).toEqual(suggestions(site, now).map((s) => s.id));
  });
  it('can all be said yes to at once, after which only the things to go and fix are left', () => {
    const after = sayYes(site, suggestions(site, now));
    expect(suggestions(after, now).map((s) => s.kind)).toEqual(['quiet', 'quiet', 'slow-link']);
    expect(recordedFarEnd(after, { deviceId: 'till-3', portId: 'lan-1' })).toEqual({ deviceId: 'sw', portId: 'lan-7' });
    expect(after.devices.find((d) => d.id === 'till-5')?.ip).toBe('10.20.0.5');
  });
  it('never asks for a model that has no room for a cable it also asks for', () => {
    // The network knows this is an 8-port switch, and that something is plugged into port 20 of what was drawn as a 24-port one.
    const shed = device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-24', mac: mac(80), hostname: 'shed' });
    const s = siteOf([shed, till(1)]);
    const l = live({ hosts: [host({ mac: mac(80), name: 'shed', kind: 'switch', maker: 'Ubiquiti', model: 'US-8-60W' }), ...hostsFor(s).slice(1)], switches: [view(keyOf(mac(80)), [port(20, { up: true, macs: [mac(1)] })])], lastScan: scanned() });
    const after = sayYes(s, suggestions(s, l));
    expect(recordedFarEnd(after, { deviceId: 'till-1', portId: 'lan-1' })).toEqual({ deviceId: 'shed', portId: 'lan-20' });
  });
  it('hands out a fresh list, so nobody can spoil it for the next', () => {
    const list = suggestions(site, now);
    list.length = 0;
    expect(suggestions(site, now)).toHaveLength(7);
  });
  it('has nothing to say about an empty site that was never scanned', () => { expect(suggestions(siteOf([]), live({}))).toEqual([]); });
});

describe('what people have said no to', () => {
  const console_ = device('d33', 'tv', { name: 'TV or streamer at 10.20.0.33', mac: mac(33), ip: '10.20.0.33' });
  const s = siteOf([console_]);
  const seen = live({ hosts: [host({ mac: mac(33), ips: ['10.20.0.33'], name: 'Games console', system: 'serial number SMP-1234' })], lastScan: scanned() });
  it('is there to bring back, most important first, as long as it is still true', () => {
    const all = suggestions(site, now);
    expect(turnedDown(site, now)).toEqual([]);
    expect(turnedDown(site, { ...now, dismissed: [all[4].id, 'quiet:long-gone', all[0].id] })).toEqual([all[0], all[4]]);
    expect(turnedDown(site, { ...now, dismissed: all.map((x) => x.id) })).toEqual(all);
  });
  it('also has what was only offered because of an earlier no', () => {
    const [serial] = suggestions(s, seen);
    const [name] = suggestions(s, { ...seen, dismissed: [serial.id] });
    expect(name.id).not.toBe(serial.id);
    const both = { ...seen, dismissed: [name.id, serial.id] };
    expect(suggestions(s, both)).toEqual([]);
    expect(turnedDown(s, both).map((x) => x.id).sort()).toEqual([name.id, serial.id].sort());
  });
});
