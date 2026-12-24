import { describe, expect, it } from 'vitest';
import { demoSite } from '../../demo/site.ts';
import type { Host, Site, SiteLive } from '../../schema.ts';
import { dependsOn } from '../../trace.ts';
import { AT, CORE, CORE_HOST, cord, device, host, hostsFor, live, mac, port, scanned, seenLink, siteOf, view } from '../test-kit.ts';
import type { Suggestion } from '../types.ts';
import { moment } from '../when.ts';
import { factsFor } from './facts.ts';
import { quietFindings } from './quiet.ts';

const brewery = demoSite();
const QUIET_SINCE = '2026-12-23T01:30:00.000Z';
/** The brewery with these devices silent. */
const without = (ids: string[], p: Partial<SiteLive> = {}, site: Site = brewery): Suggestion[] => {
  const gone = new Set(ids.map((id) => site.devices.find((d) => d.id === id)?.mac));
  const hosts = hostsFor(site).map((h) => (gone.has(h.mac) ? { ...h, online: false, lastSeen: QUIET_SINCE } : h));
  return quietFindings(factsFor(site, live({ hosts, lastScan: scanned(), ...p })));
};
const unwatched = (...ids: string[]): Site => ({ ...brewery, devices: brewery.devices.map((d) => (ids.includes(d.id) ? { ...d, watch: false } : d)) });
const titles = (list: Suggestion[]): string[] => list.map((s) => s.title);

describe('devices that have stopped answering', () => {
  it('says so for a watched device, and when it last answered', () => {
    const [s, ...more] = without(['till-3']);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ kind: 'quiet', tone: 'fault', title: 'Till 3 has stopped answering', confidence: 'certain', ops: [], action: '', about: { type: 'device', id: 'till-3' } });
    expect(s.detail).toBe(`It last answered on ${moment(QUIET_SINCE)}.`);
    expect(s.because).toEqual(['Nothing answers at 10.20.0.133']);
  });
  it('says nothing about devices nobody asked to watch, or things people carry about', () => {
    expect(without(['music', 'menu-screen', 'pc-front'])).toEqual([]);
    const site = siteOf([device('ipad', 'mobile', { mac: mac(1), watch: true }), device('lap', 'laptop', { mac: mac(2), watch: true }), device('odd', 'other', { mac: mac(3), watch: true }), device('till', 'till', { mac: mac(4), ip: '10.20.0.4', watch: true })]);
    const off = (n: number, p: Partial<Host> = {}): Host => host({ mac: mac(n), online: false, ...p });
    const now = live({ hosts: [off(1), off(2), off(3, { kind: 'mobile' }), off(4, { privateMac: true }), host({ mac: mac(9) })] });
    expect(quietFindings(factsFor(site, now))).toEqual([]);
  });
  it('says so for a virtual machine or a container on watch, whose address is made up too', () => {
    const page = { port: 3000, proto: 'tcp' as const, name: 'Web page', detail: 'Recipes' };
    const site = siteOf([device('box', 'server', { name: 'Files', mac: mac(1), watch: true }), device('odd', 'other', { name: 'Recipes', mac: mac(2), watch: true })]);
    const now = live({ hosts: [host({ mac: mac(1), online: false, kind: 'computer', privateMac: true }), host({ mac: mac(2), online: false, privateMac: true, services: [page] }), host({ mac: mac(9) })] });
    expect(titles(quietFindings(factsFor(site, now))).sort()).toEqual(['Files has stopped answering', 'Recipes has stopped answering']);
  });
  it('goes by what somebody wrote down when a scan takes a till for a tablet', () => {
    const now = live({ hosts: [host({ mac: mac(1), online: false, kind: 'mobile' }), host({ mac: mac(9) })] });
    expect(titles(quietFindings(factsFor(siteOf([device('t', 'till', { name: 'Till 7', mac: mac(1), watch: true })]), now)))).toEqual(['Till 7 has stopped answering']);
  });
  it('still says so for something hidden from the found list before anybody wrote it down', () => {
    const till = hostsFor(brewery).find((h) => h.ips[0] === '10.20.0.133')!;
    expect(titles(without(['till-3'], { hidden: [till.key] }))).toEqual(['Till 3 has stopped answering']);
  });
  it('is less sure when only a name says which device it is', () => {
    const now = live({ hosts: [host({ mac: mac(1), name: 'till-7', online: false }), host({ mac: mac(9) })] });
    expect(quietFindings(factsFor(siteOf([device('t', 'till', { name: 'Till 7', watch: true })]), now))[0].confidence).toBe('likely');
  });
  it('keeps the same id for as long as one outage lasts, and a new one for the next', () => {
    const at = (lastSeen: string) => quietFindings(factsFor(siteOf([device('t', 'till', { mac: mac(1), watch: true })]), live({ hosts: [host({ mac: mac(1), online: false, lastSeen }), host({ mac: mac(9) })] })))[0].id;
    expect(at(QUIET_SINCE)).toBe(at(QUIET_SINCE));
    expect(at(QUIET_SINCE)).not.toBe(at(AT));
  });
  it('says what the switch port shows, which tells a dead device from one that has crashed', () => {
    const site = siteOf([CORE, device('till', 'till', { mac: mac(1), watch: true })], { cables: [cord('sw/lan-3', 'till/lan-1')] });
    const say = (p: Parameters<typeof port>[1]): Suggestion => quietFindings(factsFor(site, live({ hosts: [CORE_HOST, host({ mac: mac(1), online: false }), host({ mac: mac(9), name: 'Till 9' })], switches: [view(CORE_HOST.key, [port(3, p)])] })))[0];
    expect(say({}).detail).toContain('Core switch port 3 has no link, so check its power and its cable.');
    expect(say({ up: true }).detail).toContain('Core switch port 3 still has a link, so it is plugged in and has power.');
    expect(say({ enabled: false }).detail).toContain('Core switch port 3 has been turned off on the switch.');
    expect(say({}).because).toContain('Core switch port 3 has no link');
    expect(say({ up: true, macs: [mac(1)] }).detail).toContain('Core switch port 3 still has a link');
    expect(say({ up: true, macs: [mac(9)] }).detail).toContain('Core switch port 3 sees Till 9 instead, so somebody may have moved its lead.');
  });
});

describe('when something that carries traffic goes quiet', () => {
  it('gives one finding for a switch and everything behind it', () => {
    const behind = dependsOn(brewery, 'office-switch');
    const list = without(['office-switch', ...behind]);
    expect(titles(list)).toEqual(['Office switch has stopped answering']);
    expect(list[0].detail).toContain(`${behind.length} things behind it have gone quiet too.`);
    expect(without(['pack-switch', 'cam-packaging'])[0].detail).toContain('1 thing behind it has gone quiet too: Packaging camera.');
  });
  it('blames the first thing that went, however far down the rest are', () => {
    const list = without(['core', ...dependsOn(brewery, 'core')]);
    expect(titles(list)).toEqual(['Core switch has stopped answering']);
    expect(list[0].detail).toContain('33 things behind it have gone quiet too.');
  });
  it('does not blame something when what is in between still answers', () => {
    expect(titles(without(['firewall', 'till-3'])).sort()).toEqual(['Firewall has stopped answering', 'Till 3 has stopped answering']);
  });
  it('does not take what is behind a quiet switch for something else in its port', () => {
    const site = siteOf([CORE, device('shed', 'switch', { name: 'Shed switch', templateId: 'gen-switch-8', mac: mac(1), watch: true }), device('till', 'till', { mac: mac(2) })], { cables: [cord('sw/lan-3', 'shed/lan-8'), cord('shed/lan-1', 'till/lan-1')] });
    const [s] = quietFindings(factsFor(site, live({ hosts: [CORE_HOST, host({ mac: mac(1), online: false }), host({ mac: mac(2) })], switches: [view(CORE_HOST.key, [port(3, { up: true, macs: [mac(2)] })])] })));
    expect(s.detail).toContain('Core switch port 3 still has a link');
    expect(s.detail).not.toContain('instead');
  });
  it('points out that a switch must still be passing traffic when things behind it answer', () => {
    expect(without(['office-switch'])[0].detail).toContain('7 things behind it still answer, so it is still passing traffic along.');
    expect(without(['firewall'])[0].detail).not.toContain('still answer');
  });
  it('is about the watched things when nobody is watching the switch itself', () => {
    const site = unwatched('pack-switch');
    const [s, ...more] = without(['pack-switch', ...dependsOn(site, 'pack-switch')], {}, site);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ title: '4 things behind Packaging switch have stopped answering', about: { type: 'device', id: 'line-control' } });
    expect(s.detail).toContain('It has gone quiet as well, so start there.');
    const one = without(['office-switch', 'ap-office'], {}, unwatched('office-switch'));
    expect(titles(one)).toEqual(['Office access point has stopped answering']);
    expect(one[0].detail).toContain('Office switch, which it relies on, has gone quiet as well, so start there.');
  });
  it('suspects a simple switch with no address when everything on it goes at once', () => {
    const site = siteOf([
      { ...CORE, watch: true }, device('mini', 'switch', { name: 'Bar switch', templateId: 'gen-switch-5' }),
      ...[1, 2, 3].map((n) => device(`till${n}`, 'till', { name: `Till ${n}`, mac: mac(n), watch: true })),
    ], { cables: [cord('Internet: fibre', 'sw/lan-48'), cord('sw/lan-1', 'mini/lan-5'), ...[1, 2, 3].map((n) => cord(`mini/lan-${n}`, `till${n}/lan-1`))] });
    const say = (...off: number[]) => quietFindings(factsFor(site, live({ hosts: [CORE_HOST, ...[1, 2, 3].map((n) => host({ mac: mac(n), online: !off.includes(n) }))] })));
    expect(titles(say(1, 2, 3))).toEqual(['3 things behind Bar switch have stopped answering']);
    expect(say(1, 2, 3)[0].detail).toContain('It never answers for itself, so start there');
    expect(titles(say(1, 2))).toEqual(['Till 1 has stopped answering', 'Till 2 has stopped answering']);
  });
  it('works from what the network said last when no cables are recorded', () => {
    const [ap, phone] = [host({ mac: mac(11), online: false }), host({ mac: mac(12), online: false, wifiVia: '' })];
    const site = siteOf([{ ...CORE, watch: true }, device('ap', 'access-point', { mac: mac(11), watch: true }), device('clock', 'iot', { mac: mac(12), watch: true })]);
    const now = live({ hosts: [{ ...CORE_HOST, online: false }, ap, { ...phone, wifiVia: ap.key }, host({ mac: mac(99) })], links: [seenLink(CORE_HOST.key, 7, ap.key)] });
    const list = quietFindings(factsFor(site, now));
    expect(titles(list)).toEqual(['Core switch has stopped answering']);
    expect(list[0].detail).toContain('2 things behind it have gone quiet too: ap and clock.');
  });
  it('lists a device by itself when it had another way round', () => {
    const site = siteOf([
      device('fw', 'firewall', { mac: mac(20) }), device('a', 'switch', { mac: mac(21), watch: true }), device('b', 'switch', { mac: mac(22) }), device('c', 'switch', { mac: mac(23), watch: true }),
    ], { cables: [cord('Internet: fibre', 'fw/wan-1'), cord('fw/lan-1', 'a/lan-1'), cord('fw/lan-2', 'b/lan-1'), cord('a/lan-2', 'c/lan-1'), cord('b/lan-2', 'c/lan-2')] });
    const now = live({ hosts: [20, 21, 22, 23].map((n) => host({ mac: mac(n), online: n === 20 || n === 22 })) });
    expect(titles(quietFindings(factsFor(site, now)))).toEqual(['a has stopped answering', 'c has stopped answering']);
  });
});

describe('when the last scan saw nothing', () => {
  const silent = (p: Partial<SiteLive> = {}): SiteLive => live({ hosts: hostsFor(brewery).map((h) => ({ ...h, online: false })), lastScan: scanned(), ...p });
  it('says that once, and nothing about each device', () => {
    const list = quietFindings(factsFor(brewery, silent()));
    expect(list).toEqual([expect.objectContaining({ kind: 'quiet', tone: 'look', title: 'The last scan saw nothing at all', about: { type: 'site' }, ops: [], action: '' })]);
    expect(quietFindings(factsFor(brewery, live({ lastScan: scanned() })))).toHaveLength(1); // the very first scan
    expect(quietFindings(factsFor(brewery, live({})))).toEqual([]); // never scanned
  });
  it('does not count the computer that ran the scan as an answer', () => {
    const now = silent();
    const vantage = { machine: 'sbc-vm1', networks: [{ adapter: 'eth0', ip: '10.20.0.10', cidr: '10.20.0.0/24', gateway: '10.20.0.1' }], targets: ['10.20.0.0/24'] };
    const itself = { ...now, hosts: now.hosts.map((h) => ({ ...h, online: h.ips[0] === '10.20.0.10' })), lastScan: { ...scanned()!, vantage } };
    expect(titles(quietFindings(factsFor(brewery, itself)))).toEqual(['The last scan saw nothing at all']);
  });
  it('still reports what earlier scans found when the last one only looked somewhere else', () => {
    const hosts = hostsFor(brewery).map((h) => ({ ...h, online: h.ips[0] !== '10.20.0.133', lastSeen: '2026-12-01T00:00:00.000Z' }));
    expect(titles(quietFindings(factsFor(brewery, live({ hosts, lastScan: scanned(['10.99.0.0/24']) }))))).toEqual(['Till 3 has stopped answering']);
  });
});
