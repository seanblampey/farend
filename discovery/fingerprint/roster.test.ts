import { describe, expect, it } from 'vitest';
import type { Answer, Sign } from '../net/group.ts';
import { clue } from '../names/clues.ts';
import { makeHost } from '../hosts.ts';
import { type Roster, openRoster } from './roster.ts';

const mac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`;
const key = (n: number): string => mac(n).replaceAll(':', '-');
const ip = (n: number): string => `10.20.0.${n}`;
const answer = (n: number, m = mac(n), ...signs: Sign[]): Answer => ({ ip: ip(n), mac: m, rtt: null, signs: new Set(signs.length ? signs : ['arp']) });

function open(): { roster: Roster; told: string[] } {
  const told: string[] = [];
  const roster = openRoster({ machine: 'sbc-vm1.brewery.example', maker: (m) => (m === mac(5) ? 'Brother' : '') }, (f) => told.push(`${f.total} ${f.key} ${f.label}`));
  return { roster, told };
}

describe('telling people about devices as they turn up', () => {
  it('introduces each device once, then again only when there is a better name', () => {
    const { roster, told } = open();
    roster.see(answer(5));
    roster.see(answer(7));
    roster.see(answer(5));
    roster.regroup([], 0);
    roster.hear(clue(ip(5), 'dns', { name: 'BRW00005E005305' }));
    roster.hear(clue(ip(5), 'web', { services: [{ port: 80, proto: 'tcp', name: 'Web page', detail: '' }] })); // nothing new to say about its name
    roster.hear(clue(ip(5), 'mdns', { name: 'Office printer' }));
    expect(told).toEqual([`1 ${key(5)} Brother, ${ip(5)}`, `2 ${key(7)} ${ip(7)}`, `2 ${key(5)} BRW00005E005305`, `2 ${key(5)} Office printer`]);
  });
  it('does not mistake a login page for a name', () => {
    const { roster, told } = open();
    roster.see(answer(5));
    roster.regroup([], 0);
    roster.hear(clue(ip(5), 'web', { name: 'Brother | Log On' }));
    roster.hear(clue(ip(5), 'web', { name: 'Brother HL-L2350DW series' }));
    expect(told).toEqual([`1 ${key(5)} Brother, ${ip(5)}`, `1 ${key(5)} Brother HL-L2350DW, ${ip(5)}`]);
  });
  it('uses this computer’s own name', () => {
    const { roster, told } = open();
    roster.see(answer(14, mac(14), 'self'));
    expect(told).toEqual([`1 ${key(14)} sbc-vm1`]);
  });
  it('counts a router that answers for a crowd once', () => {
    const { roster, told } = open();
    for (let n = 1; n <= 60; n++) roster.see(answer(n, mac(1)));
    expect(told).toEqual([`1 ${key(1)} ${ip(1)}`]);
    expect(roster.regroup([ip(1)], 0).devices).toHaveLength(1);
    expect(told).toHaveLength(1);
  });
  it('waits before announcing addresses that a firewall may have refused for everybody', () => {
    const { roster, told } = open();
    for (let n = 1; n <= 60; n++) roster.see(answer(n, '', 'refused'));
    roster.see(answer(70, '', 'ping'));
    roster.regroup([], 100);
    expect(told).toEqual([`1 ip-10-20-0-70 ${ip(70)}`]);
    const small = open();
    small.roster.see(answer(5, '', 'refused')); // one on its own really is somebody
    small.roster.regroup([], 100);
    expect(small.told).toEqual([`1 ip-10-20-0-5 ${ip(5)}`]);
  });
  it('says nothing about devices that are only remembered, until they speak', () => {
    const { roster, told } = open();
    roster.see(answer(5, mac(5), 'remembered'));
    roster.regroup([], 0);
    expect(told).toEqual([]);
    roster.hear(clue(ip(5), 'dns', { name: 'printer-5' })); // the name server is talking, not the device
    expect(roster.regroup([], 0).devices[0].doubtful).toBe(true);
    roster.hear(clue(ip(5), 'netbios', { name: 'PRINTER-5' }));
    expect(roster.regroup([], 0).devices[0].doubtful).toBe(false);
  });
  it('is not held up by a device that goes by hundreds of names', () => {
    const { roster } = open();
    roster.see(answer(5));
    roster.regroup([], 0);
    const clues = Array.from({ length: 200 }, (_, n) => clue(ip(5), n % 2 ? 'mdns' : 'upnp', { name: `${n} ${'aB-'.repeat(50)}`, maker: `Maker ${n}`, model: `${n} ${'c.'.repeat(50)}` }));
    const start = performance.now();
    for (const c of clues) roster.hear(c);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it('is not held up by a network of thousands', () => {
    const { roster } = open();
    for (let n = 0; n < 10_000; n++) roster.answers.set(`10.20.${n >> 8}.${n & 255}`, { ip: `10.20.${n >> 8}.${n & 255}`, mac: '', rtt: 1, signs: new Set(['ping']) });
    roster.regroup([], 10_000);
    const start = performance.now();
    roster.regroup([], 10_000);
    expect(performance.now() - start).toBeLessThan(600);
  });
  it('keeps to the key people were first told when a switch teaches us a better one', () => {
    const { roster, told } = open();
    roster.see(answer(2, '', 'ping'));
    roster.regroup([], 10);
    roster.introduce(makeHost({ mac: mac(2), ips: [ip(2)], name: 'sbc-core' }, ''), ['ip-10-20-0-2', key(2)], 2);
    roster.introduce(makeHost({ mac: mac(9), ips: [], kind: 'camera' }, ''), [key(9)], 2);
    expect(told.slice(1)).toEqual(['2 ip-10-20-0-2 sbc-core', `2 ${key(9)} Camera, ${mac(9)}`]);
  });
});
