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
