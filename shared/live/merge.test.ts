import { describe, expect, it } from 'vitest';
import { STAGES, SiteLive as LiveShape, type Host, type ScanReport, type SiteLive, type Stage, type SwitchView } from '../schema.ts';
import { mergeScan } from './merge.ts';
import { covering } from './targets.ts';
import { host, live, mac, port, seenLink, view } from './test-kit.ts';

const BEFORE = '2026-12-01T01:00:00.000Z';
const NOW = '2026-12-23T04:00:00.000Z';
const daysAgo = (n: number): string => new Date(Date.parse(NOW) - n * 86_400_000).toISOString();
const stages = (p: Partial<Record<Stage['id'], Stage['state']>> = {}): Stage[] => STAGES.map((id) => ({ id, state: p[id] ?? 'done', progress: 1, note: '' }));

const report = (hosts: Host[], p: Partial<ScanReport> & { targets?: string[] } = {}): ScanReport => {
  const { targets = ['10.20.0.0/24'], ...rest } = p;
  return { id: 'scan', startedAt: NOW, finishedAt: NOW, vantage: { machine: '', networks: [], targets }, stages: stages(), hosts, switches: [], links: [], advice: [], ...rest };
};
const known = (p: Partial<Host>): Host => host({ firstSeen: BEFORE, lastSeen: BEFORE, ...p });
const fresh = (p: Partial<Host>): Host => host({ firstSeen: NOW, lastSeen: NOW, ...p });
const one = (l: SiteLive, key: string): Host | undefined => l.hosts.find((h) => h.key === key);

describe('knowing which addresses a scan covered', () => {
  it('reads networks, ranges and single addresses', () => {
    const inside = (target: string, ...ips: string[]) => ips.map(covering([target]));
    expect(inside('10.20.0.0/24', '10.20.0.0', '10.20.0.255', '10.20.1.0')).toEqual([true, true, false]);
    expect(inside('10.20.0.77/28', '10.20.0.64', '10.20.0.79', '10.20.0.80')).toEqual([true, true, false]);
    expect(inside('10.20.0.10-50', '10.20.0.9', '10.20.0.10', '10.20.0.50', '10.20.0.51')).toEqual([false, true, true, false]);
    expect(inside('10.20.0.250 - 10.20.1.5', '10.20.0.249', '10.20.1.5', '10.20.1.6')).toEqual([false, true, false]);
    expect(inside('10.20.0.5', '10.20.0.5', '10.20.0.6', 'nonsense', '')).toEqual([true, false, false, false]);
    expect(inside('10.20.0.5/32', '10.20.0.5', '10.20.0.4')).toEqual([true, false]);
    expect(inside('0.0.0.0/0', '192.0.2.1', '2001:db8::1')).toEqual([true, false]);
    expect(inside('2001:db8::/64', '2001:db8::1', '2001:DB8:0:0:ffff::1', '2001:db8:0:1::1', '10.20.0.5')).toEqual([true, true, false, false]);
  });
  it('covers nothing when it can’t make sense of the target', () => {
    for (const bad of ['', 'printer', '10.20.0.0/33', '10.20.0.0/', '10.20.0.0/x', '10.20.0/24', '10.20.0.5-', '10.20.0.5-999', '10.20.0.5-::1']) expect(covering([bad])('10.20.0.5'), bad).toBe(false);
    expect(covering([])('10.20.0.5')).toBe(false);
  });
});

describe('folding a scan into what we knew', () => {
  it('starts from nothing', () => {
    const next = mergeScan(live({}), report([fresh({ mac: mac(1), ips: ['10.20.0.5'] })]));
    expect(next.hosts).toHaveLength(1);
    expect(next.lastScan).toMatchObject({ id: 'scan', finishedAt: NOW });
    expect(next.lastScan).not.toHaveProperty('hosts');
  });
  it('keeps when something was first seen', () => {
    const next = mergeScan(live({ hosts: [known({ mac: mac(1), ips: ['10.20.0.5'] })] }), report([fresh({ mac: mac(1), ips: ['10.20.0.9'], name: 'till-1' })]));
    expect(next.hosts).toEqual([expect.objectContaining({ firstSeen: BEFORE, lastSeen: NOW, online: true, ips: ['10.20.0.9'], name: 'till-1' })]);
  });
  it('marks what did not answer as gone quiet, with the time it last answered', () => {
    const quiet = known({ mac: mac(1), ips: ['10.20.0.5'] });
    expect(mergeScan(live({ hosts: [quiet] }), report([])).hosts).toEqual([{ ...quiet, online: false }]);
    const twice = mergeScan(mergeScan(live({ hosts: [quiet] }), report([])), report([]));
    expect(one(twice, quiet.key)).toEqual({ ...quiet, online: false });
  });
  it('leaves hosts alone when nobody asked them', () => {
    const elsewhere = known({ mac: mac(1), ips: ['10.30.0.5'] });
    const next = mergeScan(live({ hosts: [elsewhere] }), report([], { targets: ['10.20.0.0/24'] }));
    expect(next.hosts[0]).toBe(elsewhere);
    const router = known({ mac: mac(2), ips: ['10.30.0.1', '10.20.0.1'] });
    expect(mergeScan(live({ hosts: [router] }), report([])).hosts[0].online).toBe(false); // one of its addresses was asked
  });
  it('expects things without an everyday address again when the same places are scanned', () => {
    const six = known({ mac: mac(1), ips: ['fe80::1'] });
    const lost = known({ mac: mac(2), ips: ['169.254.7.7'] });
    const plain = known({ mac: mac(3), ips: [] }); // only ever seen by a switch
    const first = mergeScan(live({ hosts: [six, lost, plain] }), report([fresh({ mac: mac(9), ips: ['10.20.0.9'] })]));
    expect(first.hosts.filter((h) => !h.online)).toEqual([]); // the first scan we know of
    const again = mergeScan(first, report([fresh({ mac: mac(9), ips: ['10.20.0.9'] })]));
    expect(again.hosts.map((h) => h.online)).toEqual([false, false, true, true]);
    const smaller = mergeScan(first, report([], { targets: ['10.20.0.9'] }));
    expect(one(smaller, six.key)?.online).toBe(true);
    const askedSwitches = mergeScan(first, report([fresh({ mac: mac(9), ips: ['10.20.0.9'] })], { switches: [view(fresh({ mac: mac(9) }).key, [])] }));
    expect(one(askedSwitches, plain.key)?.online).toBe(false);
  });
  it('does not forget what it learned earlier when a quicker scan learns less', () => {
    const rich = known({
      mac: mac(1), ips: ['10.20.0.5', '10.30.0.5', '2001:db8::5'], name: 'nas', names: [{ source: 'dns', name: 'nas' }], maker: 'Sample Storage Co', model: 'Box 4', system: 'Linux', link: 'https://10.20.0.5',
      kind: 'storage', confidence: 0.9, because: ['It shares files'], services: [{ port: 445, proto: 'tcp', name: 'File sharing', detail: '' }], wifiVia: 'ap',
    });
    const poor = fresh({ mac: mac(1), ips: ['10.20.0.5'], confidence: 0.1 });
    const quick = mergeScan(live({ hosts: [rich] }), report([poor], { stages: stages({ services: 'skipped' }) })).hosts[0];
    expect(quick).toEqual({ ...rich, lastSeen: NOW });
    const full = mergeScan(live({ hosts: [rich] }), report([{ ...poor, kind: 'server', confidence: 0.4, ips: ['10.20.0.5', '2001:db8::6'] }], { switches: [view('ap', [])] })).hosts[0];
    expect(full).toMatchObject({ kind: 'server', confidence: 0.4, services: [], wifiVia: '', ips: ['10.20.0.5', '2001:db8::6', '10.30.0.5'] });
  });
  it('believes a report that something is known but not there right now', () => {
    const k = known({ mac: mac(1), ips: ['10.20.0.5'], lastSeen: daysAgo(3) });
    const said = (lastSeen: string) => mergeScan(live({ hosts: [k] }), report([fresh({ mac: mac(1), ips: ['10.20.0.5'], online: false, lastSeen })])).hosts[0];
    expect(said(daysAgo(2))).toMatchObject({ online: false, lastSeen: daysAgo(2) });
    expect(said(daysAgo(9))).toMatchObject({ online: false, lastSeen: daysAgo(3) });
  });
  it('drops phones that stopped visiting two weeks ago, and only those', () => {
    const hosts = [
      known({ mac: mac(1), privateMac: true, ips: ['10.20.0.5'], lastSeen: daysAgo(15) }), known({ mac: mac(2), privateMac: true, ips: ['10.20.0.6'], lastSeen: daysAgo(13) }),
      known({ mac: mac(3), ips: ['10.20.0.7'], lastSeen: daysAgo(400) }),
    ];
    const next = mergeScan(live({ hosts, links: [seenLink('sw', 1, hosts[0].key)] }), report([]));
    expect(next.hosts.map((h) => h.mac)).toEqual([mac(2), mac(3)]);
    expect(next.links).toEqual([]);
  });

  describe('when something was known only by its IP address', () => {
    const was = known({ ips: ['10.20.0.5'] });
    const now = fresh({ mac: mac(1), ips: ['10.20.0.5'] });
    it('is the same thing once its hardware address turns up', () => {
      const next = mergeScan(live({ hosts: [was], hidden: [was.key], dismissed: [`new-device:${was.key}`, 'quiet:other'] }), report([now]));
      expect(next.hosts).toEqual([expect.objectContaining({ key: now.key, mac: mac(1), firstSeen: BEFORE, lastSeen: NOW })]);
      expect(next.hidden).toEqual([now.key]);
      expect(next.dismissed).toEqual([`new-device:${now.key}`, 'quiet:other']);
    });
    it('goes by the history of its hardware address when both were known', () => {
      const other = known({ mac: mac(1), ips: ['10.20.0.9'], firstSeen: daysAgo(5) });
      const next = mergeScan(live({ hosts: [was, other] }), report([now]));
      expect(next.hosts).toEqual([expect.objectContaining({ key: now.key, firstSeen: daysAgo(5), ips: ['10.20.0.5'] })]);
    });
    it('carries its switches, links and Wi-Fi clients to the new key', () => {
      const phone = known({ mac: mac(7), ips: ['10.20.0.7'], wifiVia: was.key });
      const before = live({ hosts: [was, phone], switches: [view(was.key, [port(1)])], links: [seenLink(was.key, 1, phone.key)] });
      const next = mergeScan(before, report([now]));
      expect(next.switches.map((v) => v.hostKey)).toEqual([now.key]);
      expect(next.links).toEqual([seenLink(now.key, 1, phone.key)]);
      expect(one(next, phone.key)?.wifiVia).toBe(now.key);
    });
    it('is still the same thing when a scan from further away can’t see the hardware address', () => {
      const before = known({ mac: mac(1), ips: ['10.20.0.5', '10.20.0.6'], name: 'nas' });
      const far = [fresh({ ips: ['10.20.0.5'] }), fresh({ ips: ['10.20.0.6'] })];
      const next = mergeScan(live({ hosts: [before] }), report(far));
      expect(next.hosts).toEqual([expect.objectContaining({ key: before.key, mac: mac(1), name: 'nas', online: true, firstSeen: BEFORE, lastSeen: NOW, ips: ['10.20.0.5', '10.20.0.6'] })]);
    });
  });

  describe('switches', () => {
    const [a, b, c] = [known({ mac: mac(1), ips: ['10.20.0.2'] }), known({ mac: mac(2), ips: ['10.20.0.3'] }), known({ mac: mac(3), ips: ['10.30.0.2'] })];
    const before = live({ hosts: [a, b, c], switches: [a, b, c].map((h) => view(h.key, [port(1)], { model: 'old' })), links: [a, b, c].map((h) => seenLink(h.key, 1, a.key)) });
    const seen = [a, b].map((h) => ({ ...h, lastSeen: NOW }));
    it('keeps what they said last time when nobody asked them', () => {
      const next = mergeScan(before, report(seen));
      expect(next.switches).toEqual(before.switches);
      expect(next.links).toEqual(before.links);
    });
    it('replaces the ones that answered, keeps the ones out of reach, and lets go of the ones that would not answer', () => {
      const next = mergeScan(before, report(seen, { switches: [view(a.key, [port(1), port(2)], { model: 'new' })], links: [seenLink(a.key, 2, b.key)] }));
      expect(next.switches.map((v) => [v.hostKey, v.model])).toEqual([[a.key, 'new'], [c.key, 'old']]);
      expect(next.links).toEqual([seenLink(a.key, 2, b.key), seenLink(c.key, 1, a.key)]);
    });
    it('remembers when each of them was last asked', () => {
      const first = mergeScan(before, report(seen, { finishedAt: BEFORE, switches: [view(a.key, [port(1)]), view(b.key, [port(1)])] }));
      expect(mergeScan(first, report(seen)).switches.map((v) => [v.hostKey, v.readAt])).toEqual([[a.key, BEFORE], [b.key, BEFORE], [c.key, undefined]]);
      expect(mergeScan(first, report(seen, { switches: [view(b.key, [port(1)])] })).switches.map((v) => [v.hostKey, v.readAt])).toEqual([[b.key, NOW], [c.key, undefined]]);
    });
  });

  describe('more than a site can hold', () => {
    const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1);
    const ago = (seconds: number): string => new Date(Date.parse(BEFORE) - seconds * 1000).toISOString();
    const heard = range(4096).map((n) => `00:00:5e:01:${(n >> 8).toString(16).padStart(2, '0')}:${(n & 255).toString(16).padStart(2, '0')}`);
    /** What a switch in the middle of a big network says: about 80,000 characters for each port. */
    const chatty = (h: Host, ports: number): SwitchView => view(h.key, range(ports).map((n) => port(n, { up: true, macs: heard })));

    it('lets go of whatever has been quiet longest', () => {
      const hosts = range(25_000).map((n) => known({ key: `h${n}`, lastSeen: ago(n) }));
      const next = mergeScan(live({ hosts }), report([fresh({ key: 'h25000' }), fresh({ key: 'new' })]));
      expect(next.hosts.map((h) => h.key)).toEqual([...range(19_998).map((n) => `h${n}`), 'h25000', 'new']);
    });
    it('counts everything its switches said as well', () => {
      const old = range(5).map((n) => known({ mac: mac(n), ips: [`10.30.0.${n}`], lastSeen: ago(n) }));
      const links = old.map((h) => seenLink(h.key, 1, old[0].key));
      const next = mergeScan(live({ hosts: old, switches: old.map((h) => chatty(h, 190)), links }), report([fresh({ mac: mac(9), ips: ['10.20.0.9'] })]));
      expect(next.hosts.map((h) => h.mac)).toEqual([mac(1), mac(2), mac(3), mac(9)]);
      expect([next.switches, next.links].map((list: { hostKey: string }[]) => list.length)).toEqual([3, 3]);
      const wordy = mergeScan(live({ hosts: old, switches: old.map((h) => view(h.key, [port(1)])), links: old.flatMap((h) => range(40_000).map((n) => seenLink(h.key, n, h.key, { because: 'x'.repeat(300) }))) }), report([]));
      expect(wordy.hosts.map((h) => h.mac)).toEqual([mac(1), mac(2)]);
    });
    it('never lets go of anything this scan saw', () => {
      const hosts = range(5).map((n) => fresh({ mac: mac(n), ips: [`10.20.0.${n}`] }));
      const next = mergeScan(live({ hosts: [known({ mac: mac(9), ips: ['10.30.0.9'] })] }), report(hosts, { switches: hosts.map((h) => chatty(h, 190)) }));
      expect([next.hosts.map((h) => h.mac), next.switches.length]).toEqual([range(5).map(mac), 5]);
    });
    it('is more than a very big site ever needs', () => {
      const hosts = range(10_000).map((n) => known({ key: `h${n}`, name: `sbc-desk-${n}`, lastSeen: ago(n), because: ['It shares files the way Windows does', 'Made by Sample Computers, who make computers'], services: range(4).map((x) => ({ port: x, proto: 'tcp', name: 'Remote desktop', detail: 'x'.repeat(80) })) }));
      const big = live({ hosts, switches: hosts.slice(0, 300).map((h) => ({ ...chatty(h, 1), ports: [...chatty(h, 1).ports, ...range(51).map((n) => port(n + 1, { alias: `Desk ${n}` }))] })), links: range(5000).map((n) => seenLink(`h${1 + (n % 300)}`, n, `h${n}`)) });
      const next = mergeScan(big, report([fresh({ key: 'new' })]));
      expect([next.hosts.length, next.switches.length, next.links.length]).toEqual([10_001, 300, 5000]);
    });
  });

  it('leaves the people’s choices alone and never changes what it was given', () => {
    const before = live({ hosts: [known({ mac: mac(1), ips: ['10.20.0.5'] })], hidden: ['x'], dismissed: ['y'], watch: { on: true, every: 30, request: null } });
    const copy = structuredClone(before);
    const r = report([fresh({ mac: mac(2), ips: ['10.20.0.6'] })]);
    const copyOfReport = structuredClone(r);
    const next = mergeScan(before, r);
    expect([before, r]).toEqual([copy, copyOfReport]);
    expect(next).toMatchObject({ siteId: 'test', hidden: ['x'], dismissed: ['y'], watch: { on: true, every: 30 } });
  });

  it('holds together through hundreds of made-up scans in a row', () => {
    let seed = 11;
    const roll = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
    let state = live({});
    const firstSeen = new Map<string, string>();
    for (let round = 0; round < 300; round++) {
      const at = new Date(Date.parse(BEFORE) + round * 7_200_000).toISOString();
      const byKey = new Map<string, Host>();
      for (let i = roll(12); i > 0; i--) {
        const n = 1 + roll(14);
        const ip = `10.${20 + roll(2)}.0.${roll(5) ? n : 1 + roll(14)}`;
        const h = host({ mac: roll(4) ? mac(n) : '', ips: roll(9) ? [ip] : [], privateMac: n > 11, online: roll(8) > 0, firstSeen: at, lastSeen: at });
        if (h.mac || h.ips.length) byKey.set(h.key, h);
      }
      const hosts = [...byKey.values()];
      const [sw] = hosts;
      const asked = sw !== undefined && roll(3) === 0;
      const r = report(hosts, { startedAt: at, finishedAt: at, targets: roll(3) ? ['10.20.0.0/24', '10.21.0.0/24'] : [`10.${20 + roll(2)}.0.0/24`], switches: asked ? [view(sw.key, [port(1)])] : [], links: asked && hosts[1] ? [seenLink(sw.key, 1, hosts[1].key)] : [] });
      state = mergeScan(state, r);
      const keys = state.hosts.map((h) => h.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(LiveShape.safeParse(state).success).toBe(true);
      for (const h of state.hosts) {
        expect(Date.parse(h.firstSeen)).toBeLessThanOrEqual(Date.parse(h.lastSeen));
        if (h.mac && firstSeen.has(h.key) && !h.privateMac) expect(h.firstSeen).toBe(firstSeen.get(h.key)); // never moves once known
        firstSeen.set(h.key, h.firstSeen);
      }
      // Everything that just answered is there, under one key or another.
      for (const h of hosts) if (h.online) expect(state.hosts.some((x) => x.online && x.lastSeen === at && (x.key === h.key || h.ips.some((ip) => x.ips.includes(ip))))).toBe(true);
      const all = new Set(keys);
      for (const v of state.switches) expect(all.has(v.hostKey)).toBe(true);
      for (const k of state.links) expect(all.has(k.switchKey) && all.has(k.hostKey)).toBe(true);
    }
  });
});

describe('a report with more addresses than any network has', () => {
  it('keeps them all while there is room, and then the first few of each', () => {
    const six = (n: number): string[] => Array.from({ length: 64 }, (_, i) => `2001:db8:${n.toString(16)}::${(i + 1).toString(16)}`);
    const hosts = Array.from({ length: 4000 }, (_, n) => fresh({ key: `h${n}`, ips: six(n) }));
    const first = mergeScan(live({}), report(hosts));
    expect([first.hosts[0].ips.length, first.hosts[1000].ips.length, first.hosts[3999].ips]).toEqual([64, 64, six(3999).slice(0, 4)]);
    const again = mergeScan(first, report(hosts.map((h) => ({ ...h, ips: h.ips.toReversed() })))); // or a second look could double them
    expect(again.hosts.reduce((n, h) => n + h.ips.length, 0)).toBeLessThanOrEqual(100_000 + 4 * 4000);
  });
});
