import { describe, expect, it } from 'vitest';
import { consolePort, jack } from '../../library/parts.ts';
import type { Cable, Device, Site, SiteLive, SwitchPort } from '../../schema.ts';
import { CORE, CORE_HOST, cord, device, hostsFor, keyOf, live, mac, port, seenLink, siteOf, view } from '../test-kit.ts';
import { ladder } from '../heavy.ts';
import type { Suggestion } from '../types.ts';
import { factsFor } from './facts.ts';
import { loopFindings } from './loops.ts';

const small = (id: string, n: number, name: string): Device => device(id, 'switch', { name, templateId: 'gen-switch-8', mac: mac(n) });
const SHED = small('shed', 201, 'Shed switch');
const YARD = small('yard', 202, 'Yard switch');
const NET = cord('Internet: fibre', 'sw/lan-48');
const find = (site: Site, p: Partial<SiteLive> = {}): Suggestion[] => loopFindings(factsFor(site, live({ hosts: hostsFor(site), ...p })));
const joined = (...cables: Cable[]): Site => siteOf([CORE, SHED, YARD], { cables: [NET, ...cables] });
const up = (n: number, p: Partial<SwitchPort> = {}): SwitchPort => port(n, { up: true, ...p });
const [shedKey, yardKey] = [keyOf(mac(201)), keyOf(mac(202))];

describe('two ways round between the same gear', () => {
  const twice = joined(cord('sw/lan-1', 'shed/lan-1'), cord('sw/lan-2', 'shed/lan-2'));
  it('points out a second cable between two switches', () => {
    const [s, ...more] = find(twice);
    expect(more).toEqual([]);
    expect(s).toMatchObject({ id: 'loop:shed:sw', kind: 'loop', title: 'There are two ways round between Core switch and Shed switch', tone: 'look', confidence: 'likely', ops: [], action: '', about: { type: 'port', deviceId: 'sw', portId: 'lan-2' }, because: ['The record has cables both ways'] });
    expect(s.detail).toBe('The second way is Core switch port 2 to Shed switch port 2. That is fine if it was set up on purpose, as a spare or to share the load. If it wasn’t, traffic can go round and round until nothing else gets through, so unplug one of them.');
  });
  it('is certain when every port on the way has a link, and only a guess when one has not', () => {
    const say = (...shed: SwitchPort[]): Suggestion => find(twice, { switches: [view(CORE_HOST.key, [up(1), up(2)]), view(shedKey, shed)] })[0];
    expect(say(up(1), up(2)).confidence).toBe('certain');
    expect(say(up(1), port(2))).toMatchObject({ confidence: 'guess', because: ['The record has cables both ways', 'One of the ports on the way has no link right now'] });
  });
  it('finds a longer way round too', () => {
    const [s, ...more] = find(joined(cord('sw/lan-1', 'shed/lan-1'), cord('sw/lan-2', 'yard/lan-1'), cord('shed/lan-8', 'yard/lan-8')));
    expect(more).toEqual([]);
    expect(s).toMatchObject({ id: 'loop:shed:sw:yard', title: 'Core switch, Shed switch and Yard switch are joined in a circle' });
  });
  it('counts several extra cables between the same two as one finding', () => {
    const [s, ...more] = find(joined(...[1, 2, 3].map((n) => cord(`sw/lan-${n}`, `shed/lan-${n}`))));
    expect(more).toEqual([]);
    expect(s.detail).toContain('The other ways are Core switch port 2 to Shed switch port 2 and Core switch port 3 to Shed switch port 3.');
  });
  it('is only a guess through a firewall, where two cables are often meant', () => {
    const site = siteOf([CORE, device('fw', 'firewall', { name: 'Firewall' })], { cables: [cord('Internet: fibre', 'fw/wan-1'), cord('fw/lan-1', 'sw/lan-1'), cord('fw/lan-2', 'sw/lan-2')] });
    expect(find(site)[0]).toMatchObject({ confidence: 'guess', detail: expect.stringContaining('That is fine if each cable carries a different network, or one is a spare.') });
  });
  it('finds one behind an internet box when the firewall has a backup line of its own', () => {
    const cables = [cord('Internet: fibre', 'box/fiber-1'), cord('box/data-1', 'fw/wan-1'), cord('Internet: 4G', 'fw/wan-2')];
    const two = (...more: Cable[]): Site => siteOf([device('box', 'modem', { name: 'Fibre box' }), device('fw', 'firewall', { name: 'Firewall' })], { cables: [...cables, ...more] });
    expect(find(two())).toEqual([]);
    expect(find(two(cord('box/data-2', 'fw/lan-5'))).map((s) => s.title)).toEqual(['There are two ways round between Fibre box and Firewall']);
  });
  it('has nothing to say about a tidy site, or about gear that does not pass traffic on', () => {
    expect(find(joined(cord('sw/lan-1', 'shed/lan-1'), cord('sw/lan-2', 'yard/lan-1')))).toEqual([]);
    const files = siteOf([CORE, device('files', 'storage')], { cables: [NET, cord('sw/lan-1', 'files/lan-1'), cord('sw/lan-2', 'files/lan-2')] });
    expect(find(files)).toEqual([]);
    const odd = siteOf([CORE, device('box', 'other')], { cables: [NET, cord('sw/lan-1', 'box/lan-1'), cord('sw/lan-2', 'box/lan-2')] });
    expect(find(odd)).toEqual([]); // nobody knows what the box does
  });

  const seen = (p: Partial<SiteLive> = {}): Partial<SiteLive> => ({
    switches: [view(CORE_HOST.key, [up(1), up(2)]), view(shedKey, [up(1), up(2)])],
    links: [1, 2].flatMap((n) => [seenLink(CORE_HOST.key, n, shedKey, { confidence: 'certain', farPort: `Port ${n}`, because: `The switch hears it announce itself on port ${n}` }), seenLink(shedKey, n, CORE_HOST.key, { confidence: 'certain', farPort: `Port ${n}` })]), ...p,
  });
  it('sees one the switches know about before anyone writes it down', () => {
    const [s, ...more] = find(joined(cord('sw/lan-1', 'shed/lan-1')), seen());
    expect(more).toEqual([]);
    expect(s).toMatchObject({ id: 'loop:shed:sw', confidence: 'certain' });
    expect(s.detail).toContain('port 2, which isn’t in the record yet.');
  });
  it('does not spend its time on a site made of nothing but circles, and still tells what the switches see', () => {
    // Two chains of 1,500 switches, joined 3,000 times over, so each circle has thousands of switches in it.
    const long = ladder(1500, 3000);
    const site: Site = { ...long, templates: { ...long.templates, ...joined().templates }, devices: [...long.devices, CORE, SHED], cables: [...long.cables, cord('root/g5-1', 'sw/lan-48'), cord('sw/lan-1', 'shed/lan-1')] };
    const start = performance.now();
    const all = find(site, seen({ hosts: hostsFor(site) }));
    expect(performance.now() - start).toBeLessThan(1000);
    expect(all.length).toBeGreaterThan(3);
    expect(all.map((s) => s.id)).toContain('loop:shed:sw');
  });
  it('does not take a cable that was moved for one more', () => {
    expect(find(joined(cord('sw/lan-1', 'shed/lan-1')), seen({ switches: [view(CORE_HOST.key, [port(1), up(2)]), view(shedKey, [port(1), up(2)])] }))).toEqual([]);
  });
});

describe('a switch plugged into itself', () => {
  it('is a fault when both ports have a link', () => {
    const site = joined(cord('sw/lan-5', 'sw/lan-6'));
    expect(find(site)).toEqual([expect.objectContaining({ id: 'loop:sw:lan-5:lan-6', title: 'Core switch is plugged into itself', tone: 'look', confidence: 'likely' })]);
    const [s, ...more] = find(site, { switches: [view(CORE_HOST.key, [up(5), up(6)])] });
    expect(more).toEqual([]);
    expect(s).toMatchObject({ tone: 'fault', confidence: 'certain', detail: 'One cable goes from Core switch port 5 to Core switch port 6. Unplug it: traffic can go round and round until nothing else gets through.', because: ['Both ports have a link'] });
  });
  it('is found through patch panels', () => {
    const site = siteOf([CORE, device('p', 'patch-panel')], { cables: [NET, cord('sw/lan-5', 'p/p-1'), cord('p/p-1/back', 'p/p-2/back'), cord('p/p-2', 'sw/lan-6')] });
    expect(find(site).map((s) => s.id)).toEqual(['loop:sw:lan-5:lan-6']);
  });
  it('is not what a console lead does', () => {
    const site = joined(cord('sw/con-1', 'sw/lan-6'));
    const core = site.templates[CORE.templateId];
    expect(find({ ...site, templates: { ...site.templates, [core.id]: { ...core, groups: [...core.groups, consolePort()] } } })).toEqual([]);
    expect(find(joined(cord('sw/lan-5', 'sw/lan-6', { kind: 'console' })))).toEqual([]); // gear from a spreadsheet, with no console socket to put it in
  });
  it('is not what a lead from its management jack does, which is a network card of its own', () => {
    const site = joined(cord('sw/mgmt-1', 'sw/lan-6'));
    const core = site.templates[CORE.templateId];
    const withJack = { ...site, templates: { ...site.templates, [core.id]: { ...core, groups: [...core.groups, jack('mgmt', 'Mgmt', { role: 'management' })] } } };
    expect(find(withJack)).toEqual([]);
    // Heard by the switch as well, whether or not it can say which port that came from.
    for (const farPort of ['Mgmt', '']) expect(find(withJack, { switches: [view(CORE_HOST.key, [up(6)])], links: [seenLink(CORE_HOST.key, 6, CORE_HOST.key, { confidence: 'certain', farPort })] })).toEqual([]);
  });
  it('is found when a switch hears itself, and told once however many ports hear it', () => {
    const echo = (n: number, from: string) => seenLink(yardKey, n, yardKey, { confidence: 'certain', farPort: from, because: 'It heard itself on that port' });
    const say = (links: SiteLive['links']): Suggestion[] => find(joined(cord('sw/lan-2', 'yard/lan-1')), { switches: [view(yardKey, [up(1), up(5), up(6)])], links });
    expect(say([echo(5, 'Port 6'), echo(6, 'Port 5')])).toEqual([expect.objectContaining({ id: 'loop:yard:lan-5:lan-6', tone: 'fault', confidence: 'certain', because: ['It heard itself on that port'] })]);
    expect(say([echo(5, '')])[0]).toMatchObject({ id: 'loop:yard:lan-5', detail: expect.stringContaining('The cable in Yard switch port 5 comes back to the same switch.') });
  });
});
