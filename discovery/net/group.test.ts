import { describe, expect, it } from 'vitest';
import { type Answer, type Sign, groupAnswers } from './group.ts';

const mac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
const answer = (last: number, m: string, signs: Sign[] = ['arp'], rtt: number | null = null): Answer => ({ ip: `10.20.0.${last}`, mac: m, rtt, signs: new Set(signs) });
const many = (from: number, to: number, m: string, signs: Sign[] = ['arp']): Answer[] => Array.from({ length: to - from + 1 }, (_, i) => answer(from + i, m, signs));

describe('turning addresses into devices', () => {
  it('makes one device from one hardware address, with its addresses in order', () => {
    const { devices, standIns } = groupAnswers([answer(11, mac(1), ['arp', 'ping'], 2), answer(5, mac(1)), answer(7, mac(2))]);
    expect(devices).toEqual([
      { mac: mac(1), ips: ['10.20.0.5', '10.20.0.11'], rtt: 2, self: false, shared: '', doubtful: false },
      { mac: mac(2), ips: ['10.20.0.7'], rtt: null, self: false, shared: '', doubtful: false },
    ]);
    expect(standIns).toEqual([]);
  });
  it('puts the way out first on a router with several addresses', () => {
    expect(groupAnswers([answer(1, mac(1)), answer(254, mac(1))], ['10.20.0.254']).devices[0].ips).toEqual(['10.20.0.254', '10.20.0.1']);
  });
  it('keeps devices apart when there is no hardware address to go by', () => {
    const { devices } = groupAnswers([answer(5, '', ['ping'], 1), answer(6, '', ['open'])]);
    expect(devices.map((d) => [d.mac, d.ips])).toEqual([['', ['10.20.0.5']], ['', ['10.20.0.6']]]);
  });
  it('leaves out addresses a router only pretends to have, and keeps the real devices behind it', () => {
    const { devices, standIns } = groupAnswers([
      answer(1, mac(1), ['arp', 'ping'], 1), ...many(2, 200, mac(1)), answer(210, mac(1), ['arp', 'ping'], 9), answer(211, mac(1), ['arp', 'open']), answer(250, mac(2)),
    ], ['10.20.0.1']);
    expect(devices.map((d) => [d.mac, d.ips])).toEqual([[mac(1), ['10.20.0.1']], ['', ['10.20.0.210']], ['', ['10.20.0.211']], [mac(2), ['10.20.0.250']]]);
    expect(standIns).toEqual([{ ip: '10.20.0.1', count: 199, unused: true }]);
  });
  it('gives the hardware address to the quickest answer when none of them is the way out', () => {
    const { devices } = groupAnswers([answer(9, mac(1), ['ping'], 8), answer(30, mac(1), ['ping'], 0.4), ...many(40, 80, mac(1))], ['10.20.0.1']);
    expect(devices.map((d) => [d.mac, d.ips[0]])).toEqual([['', '10.20.0.9'], [mac(1), '10.20.0.30']]);
  });
  it('still mentions a silent stand-in whose own address can’t be told', () => {
    const { devices, standIns } = groupAnswers(many(40, 80, mac(1)), ['10.20.0.1']);
    expect(devices).toEqual([{ mac: mac(1), ips: [], rtt: null, self: false, shared: '', doubtful: false }]);
    expect(standIns).toEqual([{ ip: '10.20.0.40', count: 41, unused: true }]);
  });
  it('believes a server that really does have a lot of addresses', () => {
    const { devices, standIns } = groupAnswers(many(10, 39, mac(1), ['arp', 'ping']));
    expect(devices).toHaveLength(1);
    expect(devices[0].ips).toHaveLength(30);
    expect(standIns).toEqual([]);
  });
  it('keeps one device, and says so, when something answers for a whole network', () => {
    const { devices, standIns } = groupAnswers(many(1, 254, mac(1), ['arp', 'ping']), ['10.20.0.1']);
    expect(devices).toHaveLength(1);
    expect(devices[0].ips).toHaveLength(64);
    expect(standIns).toEqual([{ ip: '10.20.0.1', count: 254, unused: false }]);
  });
  it('believes an address that answered a question, however many the router pretends to have', () => {
    const { devices } = groupAnswers([answer(1, mac(1), ['ping'], 1), ...many(2, 100, mac(1)), answer(120, mac(1), ['arp', 'spoke'])], ['10.20.0.1']);
    expect(devices.map((d) => [d.mac, d.ips])).toEqual([[mac(1), ['10.20.0.1']], ['', ['10.20.0.120']]]);
  });
  describe('one hardware address for several devices, as behind a Wi-Fi extender', () => {
    const called = (last: number, names: Record<string, string[]>, more: Partial<Answer> = {}): Answer => ({ ...answer(last, mac(1), ['arp', 'spoke']), names: new Map(Object.entries(names).map(([k, v]) => [k, new Set(v)])), ...more });
    const pinged = (last: number, ttl: number, m = mac(1)): Answer => ({ ...answer(last, m, ['arp', 'ping'], 5), ttl });
    const seats = (answers: Answer[], gateways: string[] = []): [string, string[]][] => groupAnswers(answers, gateways).devices.map((d) => [d.mac, d.ips.map((ip) => ip.split('.')[3])]);

    it('keeps them apart once two of them give different names in the same language', () => {
      const behind = [answer(40, mac(1)), called(41, { mdns: ['bedroom-tv'] }), called(42, { mdns: ['mias-ipad', 'mias-ipad-2'] }), answer(44, mac(1), ['remembered'])];
      expect(seats(behind)).toEqual([[mac(1), []], ['', ['40']], ['', ['41']], ['', ['42']], ['', ['44']]]);
      expect(groupAnswers(behind).shared).toEqual([{ mac: mac(1), ips: ['10.20.0.40', '10.20.0.41', '10.20.0.42', '10.20.0.44'], sure: true }]);
      expect(groupAnswers(behind).devices.map((d) => d.doubtful)).toEqual([false, false, false, false, true]);
    });
    it('tells machines apart by the number they start every answer with', () => {
      expect(seats([pinged(41, 64), pinged(42, 128), answer(43, mac(1))])).toEqual([[mac(1), []], ['', ['41']], ['', ['42']], ['', ['43']]]);
      expect(seats([pinged(41, 64), pinged(42, 64)])).toEqual([[mac(1), ['41', '42']]]);
    });
    it('gives the hardware address to whoever it really belongs to, when that is certain', () => {
      expect(seats([pinged(40, 64), pinged(41, 63), pinged(42, 127)])).toEqual([[mac(1), ['40']], ['', ['41']], ['', ['42']]]); // the others are a router further away
      expect(seats([pinged(1, 64), pinged(41, 128)], ['10.20.0.1'])).toEqual([[mac(1), ['1']], ['', ['41']]]);
      expect(seats([called(30, { mdns: ['lounge'] }, { minder: true }), called(41, { mdns: ['mias-macbook'] })])).toEqual([[mac(1), ['30']], ['', ['41']]]); // an Apple TV, for a Mac that is asleep
      expect(seats([{ ...called(50, { mdns: ['sbc-pc1'] }), signs: new Set(['self']) }, called(51, { mdns: ['sbc-vm1'] })])).toEqual([[mac(1), ['50']], ['', ['51']]]);
    });
    it('doesn’t take one computer for several, whatever it calls itself', () => {
      const one = (...group: Answer[]): void => { expect(groupAnswers(group).devices).toHaveLength(1); };
      one(called(10, { mdns: ['sbc-nas'], netbios: ['SBC-NAS'] }), called(11, { mdns: ['sbc-nas'] })); // a NAS with two addresses
      one(called(10, { mdns: ['accounts-computer'] }), called(11, { netbios: ['ACCOUNTS-COMPUT'] })); // two languages, and one cuts names short
      one(called(10, { mdns: ['sbc-vm1', 'wiki'] }), called(11, { mdns: ['sbc-vm1', 'shop'] }), called(12, { mdns: ['sbc-vm1'] })); // an address for each website
      one(called(10, { netbios: ['sbc-node1'], mdns: ['sbc-node1'] }), called(11, { netbios: ['sbc-files'], mdns: ['sbc-node1'] })); // half of a Windows pair, looking after a name both can take
      one(called(10, { mdns: ['desk-phone'] }), pinged(11, 64)); // nothing to compare
      const shared = '00:00:5e:00:01:05';
      expect(groupAnswers([pinged(1, 255, shared), pinged(2, 64, shared)]).devices).toMatchObject([{ mac: shared, ips: ['10.20.0.1', '10.20.0.2'], shared: 'VRRP' }]); // the other router took over in between
    });
    it('wonders about three or more addresses that nothing explains', () => {
      const wonders = (group: Answer[], gateways: string[] = []): number => groupAnswers(group, gateways).shared.length;
      expect(groupAnswers(many(10, 13, mac(1))).shared).toEqual([{ mac: mac(1), ips: ['10.20.0.10', '10.20.0.11', '10.20.0.12', '10.20.0.13'], sure: false }]);
      expect(wonders(many(10, 11, mac(1)))).toBe(0);
      expect(wonders(many(10, 13, mac(1)), ['10.20.0.12'])).toBe(0); // routers do have several
      expect(wonders([10, 11, 12].map((n) => called(n, { mdns: ['sbc-vm1'] })))).toBe(0); // one name at every address
      expect(wonders([answer(9, mac(1), ['self']), ...many(10, 13, mac(1))])).toBe(0);
    });
  });
  it('recognises an address shared by two routers', () => {
    expect(groupAnswers([answer(1, '00:00:5e:00:01:05')]).devices[0].shared).toBe('VRRP');
  });
  it('doubts a device the computer only remembers, until something proves it', () => {
    const { devices } = groupAnswers([answer(5, mac(1), ['remembered']), answer(6, mac(2), ['remembered', 'ping'], 1), answer(7, mac(3))]);
    expect(devices.map((d) => d.doubtful)).toEqual([true, false, false]);
  });
  it('ignores a far firewall that turns everyone away on behalf of the whole network', () => {
    const refusals = many(1, 200, '', ['refused']);
    const some = groupAnswers([...refusals, answer(210, '', ['ping'], 3)], [], 254);
    expect(some.devices.map((d) => d.ips[0])).toEqual(['10.20.0.210']);
    expect(some.turnedAway).toBe(200);
    // A handful of refusals among hundreds of silent addresses are real devices.
    expect(groupAnswers(many(1, 20, '', ['refused']), [], 254).devices).toHaveLength(20);
    // And so are a few on a very small network.
    expect(groupAnswers(many(1, 6, '', ['refused']), [], 6).devices).toHaveLength(6);
  });
  it('marks this computer', () => {
    expect(groupAnswers([answer(57, mac(57), ['self'])]).devices[0]).toMatchObject({ self: true, doubtful: false });
  });
});
