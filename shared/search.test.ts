// Finding things by address, however it is written. The rest of what the search box does is checked in records.test.ts.
import { describe, expect, it } from 'vitest';
import { demoLive } from './demo/live.ts';
import { demoSite } from './demo/site.ts';
import { allTheSame } from './live/heavy.ts';
import { dice, muddle } from './live/muddle.ts';
import { host } from './live/test-kit.ts';
import { emptyLive, tidyMac } from './make.ts';
import { DevicePatch, Ip, type Device, type Host, type Site, type SiteLive } from './schema.ts';
import { searchSite, searchSites } from './search.ts';

const sample = demoSite();
/** The sample before anybody wrote down where its main switch gets its power. */
const unfed: Site = { ...sample, cables: sample.cables.filter((c) => c.id !== 'power-core') };
/** The sample as it is kept on disk, so an address in it can be written the way older versions of Farend kept them. */
const withPrinter = (patch: Partial<Device>): Site => ({ ...sample, devices: sample.devices.map((d) => (d.id === 'printer' ? { ...d, ...patch } : d)) });
const found = (site: Site, q: string, live: SiteLive | null = null, max = 200): string[] => searchSite(site, live, q, max).map((h) => h.id);

const pairs = (mac: string, n: number, between: string): string => (mac.replaceAll(':', '').match(new RegExp(`.{${n}}`, 'g')) as string[]).join(between);
const short = (mac: string, between = ':'): string => mac.split(':').map((x) => x.replace(/^0/, '')).join(between);
/** Every way of writing one that the edit window takes. */
const SPELLINGS: Record<string, (mac: string) => string> = {
  'as Farend keeps it': (m) => m, 'in capitals': (m) => m.toUpperCase(), 'the way Windows does': (m) => pairs(m, 2, '-').toUpperCase(), 'without anything between': (m) => pairs(m, 12, ''),
  'the way Cisco does': (m) => pairs(m, 4, '.'), 'the way Huawei does': (m) => pairs(m, 4, '-'), 'the way HP does': (m) => pairs(m, 6, '-'),
  'with spaces, as on a sticker': (m) => pairs(m, 2, ' ').toUpperCase(), 'in fours with spaces': (m) => pairs(m, 4, ' '), 'in halves with a space': (m) => pairs(m, 6, ' '), 'with dots': (m) => pairs(m, 2, '.'),
  'without the noughts in front': (m) => short(m), 'without the noughts, with dashes': (m) => short(m, '-'),
};

describe('finding a hardware address', () => {
  const mac = '00:00:5e:00:53:e1';
  const site = withPrinter({ mac });
  it.each(Object.entries(SPELLINGS))('works %s', (_, write) => {
    const q = write(mac);
    expect(tidyMac(q)).toBe(mac);
    expect(found(site, q)).toEqual(['printer']);
    expect(found(site, `  ${q} `)).toEqual(['printer']);
    for (const words of [`is ${q} the camera?`, `till (${q})`, `MAC: ${q}`, `${q}, ${q}`]) expect(found(site, words), words).toEqual(['printer']);
  });
  it('works for any address at all, whatever is between the pairs', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const d = dice(seed);
      const any = Array.from({ length: 6 }, () => d.under(256).toString(16).padStart(2, '0')).join(':');
      const between = d.pick(['', ':', '-', '.', ' ']);
      const mixed = any.split(':').reduce((s, x) => `${s}${d.chance(0.3) ? '' : between}${x}`);
      for (const q of [mixed, mixed.toUpperCase(), d.pick(Object.values(SPELLINGS))(any)]) {
        expect(tidyMac(q), q).toBe(any);
        expect(found(withPrinter({ mac: any }), q)[0], `seed ${seed}: ${q} for ${any}`).toBe('printer');
      }
    }
  });
  it('says nothing rather than something else when nobody has that address', () => {
    for (const write of Object.values(SPELLINGS)) expect(found(site, write('00:00:5e:00:53:fe')), write('00:00:5e:00:53:fe')).toEqual([]);
  });
  it('finds it while it is still being typed', () => {
    for (const [how, write] of Object.entries(SPELLINGS)) {
      const q = write(mac);
      if (how === 'with dots') continue; // half of one looks like an IP address
      // From three pairs on. Before that it could be anything.
      for (let n = 8; n <= q.length; n++) expect(found(site, q.slice(0, n)), q.slice(0, n)).toContain('printer');
    }
  });
  it('takes the last digit as a whole pair and as half of one', () => {
    // The menu screen has 53:0e, and this gives the core switch 53:e2.
    const two = { ...sample, devices: sample.devices.map((d) => (d.id === 'core' ? { ...d, mac: '00:00:5e:00:53:e2' } : d)) };
    for (const q of ['00:00:5e:00:53:e', '0:0:5e:0:53:E', '00-00-5e-00-53-e']) expect(found(two, q), q).toEqual(['menu-screen', 'core']);
  });
});

describe('finding part of a hardware address', () => {
  const site = withPrinter({ mac: '00:00:5e:00:53:e1' });
  it('works in every way of writing it', () => {
    for (const q of ['53:e1', '53-E1', '53e1', '00:53:e', '5e:00:53', '00:5e', '0000-5e00', '0000.5e00', '5e00-53e1', '5e00.53e1', '0000-5e00-53', '00005e-00', '00 00 5e', '0000 5e00', '0:53:e1']) expect(found(site, q), q).toContain('printer');
  });
  it('looks everywhere in an address, not only at the last place those digits turn up', () => {
    expect(found(site, '00:0')).toContain('printer');
    for (let seed = 1; seed <= 300; seed++) {
      const d = dice(seed);
      // Only two digits to choose from, so the same few turn up all over the place.
      const two = Array.from({ length: 6 }, () => d.pick(['00', '0e', 'e0', 'ee']));
      const from = d.under(4);
      const q = two.slice(from, from + 2 + d.under(5 - from)).join(d.pick([':', '-', '']));
      expect(found(withPrinter({ mac: two.join(':') }), q), `seed ${seed}: ${q} in ${two.join(':')}`).toContain('printer');
    }
  });
  it('only counts whole pairs', () => { for (const q of ['05:e0', '05-e0', '05e0']) expect(found(site, q), q).not.toContain('printer'); });
  it('puts the end of an address first, which is the part people read out', () => {
    const two = { ...sample, devices: sample.devices.map((d) => ({ ...d, mac: d.id === 'printer' ? '00:00:5e:53:e1:00' : d.id === 'core' ? '00:00:5e:00:53:e1' : '' })) };
    for (const q of ['53:e1', '53e1', '53-e1']) expect(found(two, q), q).toEqual(['core', 'printer']);
  });
  it('leaves names, labels and plain numbers alone', () => {
    expect(searchSite(sample, null, 'A 17')[0]).toMatchObject({ type: 'cable', title: 'A-17' });
    const labels = ['5e00-53a1', 'A101-0203', 'CAFE 0012', 'AB12CD-0034'];
    const site = { ...withPrinter({ notes: 'Serviced 2024 2025 2026' }), cables: sample.cables.map((c, i) => ({ ...c, label: labels[i] ?? '' })) };
    const first = (q: string): string | undefined => searchSite(site, null, q)[0]?.title;
    for (const label of labels) expect(first(label.toLowerCase())).toBe(label);
    // A number that isn't there still gets the nearest label.
    expect(['a101-0299', 'cafe 0013', 'ab12cd-0035'].map(first)).toEqual(['A101-0203', 'CAFE 0012', 'AB12CD-0034']);
    for (const q of ['2024 2025 2026', 'printer 2024 2025 2026']) expect(found(site, q), q).toEqual(['printer']);
  });
});

/** Ways of writing one IPv6 address that all mean the same. */
function spellings(groups: number[], d: ReturnType<typeof dice>): string[] {
  const plain = groups.map((g) => g.toString(16));
  const padded = plain.map((g) => g.padStart(4, '0'));
  const zeros = groups.flatMap((_, from) => groups.map((_, i) => i + 1).filter((to) => to - from > 0 && groups.slice(from, to).every((g) => g === 0)).map((to) => ({ from, to })));
  const cut = zeros.map(({ from, to }) => `${plain.slice(0, from).join(':')}::${plain.slice(to).join(':')}`);
  const four = `${plain.slice(0, 6).join(':')}:${[groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255].join('.')}`;
  const all = [plain.join(':'), padded.join(':'), four, ...cut];
  return [...all, ...all.map((x) => x.toUpperCase()), d.pick(all).replace(/[a-f]/, (x) => x.toUpperCase())].filter((x) => Ip.safeParse(x).success);
}

describe('finding an IPv6 address', () => {
  it('works in capitals and in small letters, for records made before Farend changed them to small ones', () => {
    const old = withPrinter({ ip: '2001:DB8::AB:1' });
    for (const q of ['2001:DB8::AB:1', '2001:db8::ab:1', '2001:DB8', '2001:db8::a', '::AB:1', 'ab:1']) expect(found(old, q)[0], q).toBe('printer');
    // It is shown the way it was written down.
    expect(searchSite(old, null, '2001:db8::ab:1')).toMatchObject([{ id: 'printer', detail: 'Office, by the kitchenette. IP 2001:DB8::AB:1' }]);
  });
  it('works however it is written', () => {
    const site = withPrinter({ ip: '2001:db8::ab:1' });
    for (const q of ['2001:db8:0:0:0:0:ab:1', '2001:0db8:0000:0000:0000:0000:00ab:0001', '2001:0DB8::00AB:0001', '2001:db8:0::ab:1', '2001:db8::0.171.0.1']) expect(found(site, q), q).toEqual(['printer']);
    for (const q of ['is 2001:db8::ab:1 the camera?', '[2001:db8::ab:1]', 'https://[2001:db8::ab:1]:8443/login', '2001:db8::ab:1/64', '2001:db8::ab:1%eth0', 'printer 2001:DB8:0:0:0:0:AB:1.']) expect(found(site, q), q).toEqual(['printer']);
    expect(found(site, '2001:db8::ab:2')).toEqual([]);
  });
  it('works for any address, written down in one way and asked for in another', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const d = dice(seed);
      const groups = Array.from({ length: 8 }, (_, i) => (i === 0 ? 0x2001 : i === 1 ? 0xdb8 : d.chance(0.6) ? 0 : d.under(d.pick([16, 256, 65536]))));
      const all = spellings(groups, d);
      const [ip, q] = [d.pick(all), d.pick(all)];
      expect(found(withPrinter({ ip }), q)[0], `seed ${seed}: ${ip} on record, asked for as ${q}`).toBe('printer');
      expect(found(withPrinter({ ip }), `camera ${q}`)[0], `seed ${seed}: ${ip} on record, asked for as camera ${q}`).toBe('printer');
    }
  });
  it('finds it while it is still being typed, in the short way and in the long way', () => {
    for (const ip of ['2001:db8::ab:1', '2001:DB8:0:0:0:0:AB:1']) for (const q of ['2001:db8::ab:1', '2001:db8:0:0:0:0:ab:1']) for (let n = 6; n <= q.length; n++) expect(found(withPrinter({ ip }), q.slice(0, n)), `${q.slice(0, n)} for ${ip}`).toContain('printer');
  });
  it('knows an IPv4 address in IPv6 clothes, and one with a port or a mask on the end', () => {
    for (const q of ['::ffff:10.20.0.99', '::FFFF:A14:63', '0:0:0:0:0:ffff:10.20.0.99', '10.20.0.99:8443', 'http://10.20.0.99:8080/x', '10.20.0.99/24', 'see 10.20.0.99:8443']) expect(found(withPrinter({ ip: '10.20.0.99' }), q), q).toEqual(['printer']);
    for (const ip of ['::ffff:10.20.0.99', '::ffff:a14:63']) expect(found(withPrinter({ ip }), '10.20.0.99'), ip).toEqual(['printer']);
  });
  it('does not take every address with noughts in it for one asked for by its noughts', () => {
    const host: Host = {
      key: 'h', mac: '00:00:5e:00:53:e1', ips: ['FE80::200:5EFF:FE00:53E1%eth0', '2001:db8::7'], name: 'visitor', names: [], maker: '', model: '', system: '', kind: 'other', confidence: 0.5, because: [], services: [], link: '',
      online: true, rtt: 1, privateMac: false, wifiVia: '', firstSeen: '2026-12-01T01:00:00.000Z', lastSeen: '2026-12-01T01:00:00.000Z',
    };
    const live = { ...emptyLive(sample.id), hosts: [host] };
    expect(searchSite(sample, live, '00:00', 200).find((h) => h.id === 'h')?.detail).toContain('MAC 00:00:5e:00:53:e1');
    expect(searchSite(sample, live, '53:00:00', 200)).toEqual([]);
    expect(found(sample, 'fe80::200:5eff:fe00:53e1', live)).toEqual(['h']);
  });
});

it('writes IPv6 addresses in small letters from now on, and leaves everything else about an address alone', () => {
  expect(['2001:DB8::AB:1', '2001:db8::ab:1', '10.20.0.5', ''].map((x) => Ip.parse(x))).toEqual(['2001:db8::ab:1', '2001:db8::ab:1', '10.20.0.5', '']);
  expect(DevicePatch.parse({ ip: 'FE80::1' })).toEqual({ ip: 'fe80::1' });
  for (const bad of ['2001:db8::g', '10.20.0.300', 'printer', ' ::1', '::1%eth0']) expect(Ip.safeParse(bad).success, bad).toBe(false);
});

describe('finding a socket', () => {
  const live = demoLive('2026-12-01T02:00:00.000Z');
  const answers = (q: string, l: SiteLive | null = live, site = sample): string[] => searchSite(site, l, q, 100).map((h) => `${h.title}: ${h.detail}`);
  const sockets = (q: string): string[] => searchSite(sample, live, q, 100).filter((h) => h.type === 'port').map((h) => `${h.id}.${h.portId}`);

  it('calls it what is printed next to it', () => {
    expect(answers('battery backup 3')[0]).toBe('Battery backup outlet 3: Nothing recorded here');
    expect(answers('core 17')[0]).toMatch(/^Core switch port 17: To Taproom access point/);
    expect(answers('firewall power')[0]).toBe('Firewall power inlet: To Power strip, outlet 3');
    // The only one on it. Without a word for it this would read as the till itself.
    expect(answers('till 1 lan')[0]).toMatch(/^Till 1 port LAN: To Core switch, port 1/);
  });
  it('takes the word for the kind of socket', () => {
    expect(sockets('battery backup outlet 3')).toEqual(['ups.out-3', 'pack-ups.out-3']);
    expect(sockets('outlet 3').every((x) => x.endsWith('.out-3'))).toBe(true);
    expect(sockets('outlet 3').length).toBeGreaterThan(1);
    expect(sockets('core port 3')).toEqual(['core.lan-3', 'core.sfp-3']);
  });
  it('says what the switch can see when nobody has written it down', () => {
    expect(answers('office switch 7')[0]).toBe('Office switch port 7: Office printer. The switch can see it here, but no cable is recorded');
    expect(answers('packaging switch 9')[0]).toBe('Packaging switch port 9: Barrel room sensor. The switch can see it here, but no cable is recorded');
    expect(answers('core 48')[0]).toBe('Core switch port 48: Turned off on purpose');
  });
  it('only says that nothing is plugged in when the switch says so', () => {
    expect(answers('core 30')[0]).toBe('Core switch port 30: Nothing plugged in');
    expect(answers('core 30', null)[0]).toBe('Core switch port 30: Nothing recorded here');
  });
  it('leaves power sockets out unless it is asked about that very thing', () => {
    expect(sockets('power')).toEqual([]);
    expect(sockets('core power')).toEqual(['core.in-1']);
    expect(answers('core power')).toEqual(['CORE POWER: Core switch to Power strip outlet 1', 'Core switch power inlet: To Power strip, outlet 1']);
    expect(answers('core power', live, unfed)).toEqual(['Core switch power inlet: Nothing recorded here']);
  });
});

describe('a question with a great many answers', () => {
  it('gives the best of them, the same ones however many are asked for', () => {
    const now = demoLive('2026-12-01T02:00:00.000Z');
    for (let seed = 1; seed <= 25; seed++) {
      const places = [muddle(sample, now, seed, 20), { site: { ...sample, id: 'other' }, live: seed % 2 ? now : null }];
      for (const q of ['1', '2', 'port 1', 'core 1', 'switch 1', 'outlet', 'till', 'e', 'cat6', '10.20', '53:', 'camera', 'swich 1', 'zz 1']) {
        const all = searchSites(places, q, 1e6);
        for (const n of [1, 7, 50]) expect(searchSites(places, q, n), `${q}, ${n} of ${all.length}, seed ${seed}`).toEqual(all.slice(0, n));
      }
    }
  });
  it('does not keep them all to choose from', () => {
    const site = allTheSame(400); // 921,600 sockets with a 1 and a 2 on them
    searchSite(site, null, 'zzz'); // gets the words of the site together first
    const start = performance.now();
    for (const q of ['1', '1 2', 'port 1']) expect(searchSite(site, null, q).map((h) => `${h.id}.${h.portId}`).slice(0, 2), q).toEqual(['d0.g0-1', 'd0.g0-2']);
    expect(performance.now() - start).toBeLessThan(400);
  });
  it('takes the sockets of a device in the order they are printed', () => {
    const site = allTheSame(2);
    const sockets = searchSite(site, null, 'box a 1', 1e6).map((h) => `${h.id}.${h.portId}`);
    expect(sockets).toHaveLength(2304);
    expect([sockets[0], sockets[95], sockets[96], sockets[2303]]).toEqual(['d0.g0-1', 'd0.g0-96', 'd0.g1-1', 'd0.g23-96']);
  });
});

describe('a network where everything has a great many long names', () => {
  it('is looked through quickly, and everything can still be found by its first name', () => {
    // Each of these signs unfolds into 18 letters.
    const names = Array.from({ length: 32 }, (_, i) => ({ source: 'mdns' as const, name: `${i}${'\ufdfa'.repeat(190)}` }));
    const hosts = Array.from({ length: 1500 }, (_, i) => host({ key: `h${i}`, name: `thing-${i}`, names: [...names.slice(1), { source: 'dns', name: `also-${i}` }] }));
    const live: SiteLive = { ...emptyLive(sample.id), hosts };
    const start = performance.now();
    expect(searchSite(sample, live, 'thing 1499').map((h) => h.id)).toEqual(['h1499']);
    expect(performance.now() - start).toBeLessThan(2500);
    expect(searchSite(sample, live, 'also 7')[0].id).toBe('h7');
  });
});
