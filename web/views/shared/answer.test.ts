import { describe, expect, test } from 'vitest';
import { demoLive } from '../../../shared/demo/live.ts';
import { demoSite } from '../../../shared/demo/site.ts';
import { LIBRARY } from '../../../shared/library/index.ts';
import type { Target } from '../../../shared/live.ts';
import { emptyLive, internetEnd, makeCable, makeDevice, makeRack, makeRoom, makeSite, placeEnd, portEnd } from '../../../shared/make.ts';
import { portsOf } from '../../../shared/lookup.ts';
import { NO_LOSS } from '../../../shared/power.ts';
import type { Cable, Device, PortKind, Site } from '../../../shared/schema.ts';
import { trimForSharing } from '../../../server/trim.ts';
import { answerOf, ifPulled, inWords, pullWords, pulseOf, type Asked } from './answer.ts';

const NOW = '2026-12-01T02:00:00.000Z';
const at = Date.parse(NOW);
const [sample, live] = [demoSite(), demoLive(NOW)];
/** The sample before anybody wrote down where the main switch gets its power, or about the server's second supply. */
const unfed: Site = { ...sample, cables: sample.cables.filter((c) => c.id !== 'power-core' && c.id !== 'power-server-2') };
const port = (deviceId: string, portId: string): Asked => ({ type: 'port', deviceId, portId });
const says = (site: Site, of: Asked, l = live): string => { const a = answerOf(site, l, of); return a ? `${inWords(a)}. ${a.where}` : 'nothing'; };

const kind = (k: Device['kind']) => LIBRARY.find((t) => t.kind === k && t.groups.some((g) => (k === 'pdu' ? g.kind === 'outlet' : true)))!;
/** A small site put together by hand. */
function build(devices: [id: string, name: string, kind: Device['kind'], place?: Device['place']][], cables: (Partial<Cable> & Pick<Cable, 'a' | 'b'>)[]): Site {
  const made = devices.map(([id, name, k, place = { type: 'room', roomId: 'office', spot: '' }]) => makeDevice({ id, name, kind: k, templateId: kind(k).id, place }));
  return makeSite({ name: 'Small', rooms: [makeRoom('Office', 'office')], racks: [makeRack({ id: 'r1', name: 'Rack' })], devices: made, cables: cables.map((c) => makeCable(c)), templates: Object.fromEntries(devices.map(([, , k]) => [kind(k).id, kind(k)])) });
}
const ports = (k: Device['kind'], of: PortKind): string[] => [...portsOf(kind(k)).values()].filter((p) => p.kind === of).map((p) => p.id);
const inRack = (u: number): Device['place'] => ({ type: 'rack', rackId: 'r1', u, side: 'front', offset: 0 });

describe('a port', () => {
  test('ends in what is on the far end, through the panel, and says where that is', () => {
    expect(says(sample, port('core', 'lan-17'))).toBe('Port 17 on Core switch goes to Taproom access point. Taproom, ceiling, above the bar');
    expect(says(sample, port('panel-a', 'p-17'))).toBe('Port 17 on Patch panel A goes to Taproom access point. Taproom, ceiling, above the bar');
  });
  test('names the far port only when there is more than one it could be', () => {
    expect(says(sample, port('core', 'lan-47'))).toBe('Port 47 on Core switch goes to Firewall. Port LAN 1, Main rack, unit 17');
    expect(says(sample, port('core', 'lan-1'))).toBe('Port 1 on Core switch goes to Till 1. Taproom, front bar, left');
  });
  test('that is empty in the record says so, and does not claim there is no cable', () => {
    const a = answerOf(sample, live, port('core', 'lan-4'))!;
    expect(inWords(a)).toBe('Port 4 on Core switch: Nothing plugged in');
    expect(a.where).toContain('If you can see a cable in it, nobody has written it down');
    expect(pulseOf(sample, live, a, at)).toBeNull();
  });
  test('with something in it that only the switch knows about, which has a name only when details are shared', () => {
    const shared = trimForSharing(sample, live, false);
    expect(says(shared.site, port('pack-switch', 'lan-9'), shared.live)).toBe('Port 9 on Packaging switch goes to Something not in the record. The switch can see it, but nobody has written it down.');
    expect(answerOf(shared.site, shared.live, port('pack-switch', 'lan-9'))?.hostKey).toBeUndefined();
    expect(says(sample, port('pack-switch', 'lan-9'))).toMatch(/^Port 9 on Packaging switch goes to Barrel room sensor\./);
    expect(live.hosts.find((h) => h.key === answerOf(sample, live, port('pack-switch', 'lan-9'))?.hostKey)?.name).toBe('Barrel room sensor');
  });
  test('whose other end nobody has written down', () => {
    expect(says(sample, port('office-switch', 'lan-11'))).toBe('Port 11 on Office switch goes to Patch panel B port 11. Nobody has written down where it goes from there.');
    expect(says(sample, port('panel-b', 'p-11'))).toBe('Port 11 on Patch panel B goes to Office switch. Port 11, Main rack, unit 19. Nobody has written down what is behind the panel.');
  });
  test('for power is an outlet, or a socket that is fed', () => {
    expect(says(sample, port('ups', 'out-1'))).toMatch(/^Outlet 1 on Battery backup goes to Power strip\./);
    expect(says(sample, port('pdu', 'in-1'))).toMatch(/^The power inlet on Power strip is fed from Battery backup\. Outlet 1,/);
    const [[plugPack], [outlet]] = [ports('modem', 'dc'), ports('pdu', 'outlet')];
    const site = build([['box', 'Fibre box', 'modem', inRack(8)], ['strip', 'Strip', 'pdu', inRack(2)]], [{ a: portEnd('strip', outlet), b: portEnd('box', plugPack) }]);
    expect(says(site, port('box', plugPack), emptyLive(site.id))).toBe('The plug pack socket on Fibre box is fed from Strip. Outlet 1, Rack, unit 2');
    expect(says(site, port('strip', outlet), emptyLive(site.id))).toBe('Outlet 1 on Strip goes to Fibre box. Rack, unit 8');
  });
  test('where power comes in is never called empty: the thing is running, and nobody has written down from where', () => {
    const a = answerOf(unfed, live, port('core', 'in-1'))!;
    expect(says(unfed, port('core', 'in-1'))).toBe('The power inlet on Core switch: Not in the record. Nobody has written down where it gets its power.');
    expect(pulseOf(unfed, live, a, at)).toBeNull();
    expect(inWords(answerOf(sample, live, port('ups', 'out-3'))!)).toBe('Outlet 3 on Battery backup: Nothing plugged in');
  });
  test('says which power socket it is when there are two', () => {
    expect(says(sample, port('server', 'psu-1'))).toBe('Power inlet Power 1 on Brew server is fed from Battery backup. Outlet 2, Main rack, unit 1');
    expect(inWords(answerOf(sample, live, port('server', 'psu-2'))!)).toBe('Power inlet Power 2 on Brew server is fed from Wall socket 2, behind the rack');
    expect(inWords(answerOf(unfed, live, port('server', 'psu-2'))!)).toBe('Power inlet Power 2 on Brew server: Not in the record');
  });
  test('that is not in the record gives no answer', () => {
    expect(answerOf(sample, live, port('core', 'lan-900'))).toBeNull();
    expect(answerOf(sample, live, port('gone', 'lan-1'))).toBeNull();
  });
});

describe('a cable', () => {
  test('goes to the end that is out in the building', () => {
    expect(says(sample, { type: 'cable', id: 'lead-core-17' })).toBe('Cable A-17 goes to Taproom access point. Taproom, ceiling, above the bar');
  });
  test('between two things in racks joins them, port to port', () => {
    const uplink = sample.cables.find((c) => c.label === 'FW LAN 1')!;
    expect(says(sample, { type: 'cable', id: uplink.id })).toBe('Cable FW LAN 1 joins Core switch and Firewall. Port 47 to port LAN 1');
    // The recorder has one network port, so only the switch's is worth saying.
    const recorder = sample.cables.find((c) => c.label === 'RECORDER')!;
    expect(says(sample, { type: 'cable', id: recorder.id })).toBe('Cable RECORDER joins Core switch and Camera recorder. Port 45 on Core switch');
  });
  test('without a label is known by its colour', () => {
    expect(says(sample, { type: 'cable', id: 'desk-front' })).toMatch(/^This blue cable joins Front desk phone and Front desk computer\./);
    const bare: Site = { ...sample, cables: sample.cables.map((c) => (c.id === 'desk-front' ? { ...c, color: null } : c)) };
    expect(says(bare, { type: 'cable', id: 'desk-front' })).toMatch(/^This cable joins Front desk phone and Front desk computer\./);
  });
  test('that ends at a place in words, or at the internet', () => {
    const site = build([['sw', 'Switch', 'switch', inRack(4)]], [{ id: 'a', label: '7', a: portEnd('sw', 'lan-1'), b: placeEnd('Wall by the window') }, { id: 'b', a: portEnd('sw', 'lan-2'), b: internetEnd('Fibre') }]);
    expect(says(site, { type: 'cable', id: 'a' }, emptyLive(site.id))).toContain('Cable 7 goes to Wall by the window');
    expect(says(site, { type: 'cable', id: 'b' }, emptyLive(site.id))).toMatch(/goes to The internet\. Fibre$/);
  });
});

describe('a device', () => {
  test('out in the building with one lead is plugged into a port', () => {
    const a = answerOf(sample, live, { type: 'device', id: 'till-2' })!;
    expect(inWords(a)).toBe('Till 2 is plugged into Core switch port 2');
    expect([a.where, a.deviceId]).toEqual(['Main rack, unit 22', 'core']);
  });
  test('in a rack, or with nothing plugged into it, has no short answer', () => {
    expect(answerOf(sample, live, { type: 'device', id: 'core' })).toBeNull();
    const site = build([['pc', 'Computer', 'computer']], []);
    expect(answerOf(site, emptyLive(site.id), { type: 'device', id: 'pc' })).toBeNull();
  });
});

describe('whether it is alive', () => {
  const pulse = (of: Asked) => pulseOf(sample, live, answerOf(sample, live, of)!, at);
  test('comes from the switch', () => expect(pulse(port('core', 'lan-17'))).toEqual({ light: 'good', words: 'Linked at 1 Gb, giving 11.3 W' }));
  test('says when the far end has gone quiet', () => expect(pulse(port('core', 'lan-3'))?.words).toMatch(/^Gone quiet, last answered/));
  test('is about this very cable, even when the thing has been moved to another port', () => {
    expect(pulse(port('panel-b', 'p-6'))).toEqual(pulse(port('office-switch', 'lan-6')));
    expect(pulse(port('panel-b', 'p-6'))?.light).toBe('off');
  });
  test('is not made up when nobody has told us', () => {
    const site = build([['sw', 'Switch', 'switch'], ['pc', 'Computer', 'computer']], [{ a: portEnd('sw', 'lan-1'), b: portEnd('pc', 'lan') }]);
    const nobody = emptyLive(site.id);
    const a = answerOf(site, nobody, port('sw', 'lan-1'));
    expect(a && pulseOf(site, nobody, a, at)).toBeNull();
  });
});

describe('pulling it out', () => {
  const lost = (site: Site, of: Asked, l = live) => ifPulled(site, l, answerOf(site, l, of)!, at);
  test('names the one thing that loses the internet, or counts them', () => {
    expect(pullWords(sample, lost(sample, port('core', 'lan-2')))).toBe('Pull it out and Till 2 loses the internet.');
    const uplink = lost(sample, port('core', 'lan-47'));
    expect(pullWords(sample, uplink)).toBe(`Pull it out and ${uplink.cut.length} things lose the internet.`);
    expect(uplink.cut.length).toBeGreaterThan(20);
  });
  test('costs nothing when it is dead already', () => {
    expect(lost(sample, port('core', 'lan-3'))).toEqual(NO_LOSS); // Till 3 has gone quiet
    expect(lost(sample, port('core', 'lan-47')).cut).not.toContain('till-3');
  });
  test('of a power lead takes everything on the strip with it, except what has a second lead', () => {
    const [[o1, o2], [inlet], [battery, second]] = [ports('pdu', 'outlet'), ports('pdu', 'inlet'), ports('ups', 'outlet')];
    const gear: Parameters<typeof build>[0] = [['ups', 'Battery', 'ups'], ['strip', 'Strip', 'pdu'], ['b', 'Strip B', 'pdu'], ['c', 'Strip C', 'pdu']];
    const main: Asked = { type: 'cable', id: 'main' };
    const leads: Parameters<typeof build>[1] = [{ id: 'main', a: portEnd('ups', battery), b: portEnd('strip', inlet) }, { id: 'b', a: portEnd('strip', o1), b: portEnd('b', inlet) }];
    const pull = (site: Site, of = main) => pullWords(site, lost(site, of, emptyLive(site.id)));
    expect(pull(build(gear, leads))).toBe('Pull it out and Strip and Strip B lose power.');
    expect(pull(build(gear, leads), { type: 'cable', id: 'b' })).toBe('Pull it out and Strip B loses power.');
    expect(pull(build(gear, [...leads, { a: portEnd('strip', o2), b: portEnd('c', inlet) }]))).toBe('Pull it out and Strip and the 2 things it powers lose power.');
    // Strip B has another lead, straight from the battery.
    const twice = build(gear, leads);
    const other = makeDevice({ ...twice.devices[2], templateId: 'two-leads' });
    const template = { ...kind('pdu'), id: 'two-leads', groups: kind('pdu').groups.flatMap((g) => (g.kind === 'inlet' ? [g, { ...g, id: 'spare' }] : [g])) };
    const spare = [...portsOf(template).values()].filter((p) => p.kind === 'inlet')[1].id;
    const safe: Site = { ...twice, devices: twice.devices.map((d) => (d.id === 'b' ? other : d)), templates: { ...twice.templates, 'two-leads': template }, cables: [...twice.cables, makeCable({ id: 'b2', a: portEnd('ups', second), b: portEnd('b', spare) })] };
    expect(pull(safe)).toBe('Pull it out and Strip loses power.');
    expect(pull(safe, { type: 'cable', id: 'b' })).toBe('Strip B has another supply, from Battery outlet 2, so it should stay on without this one.');
    // It has two sockets and only one is in the record. The other is probably in use, so nobody can promise it goes dark.
    const half: Site = { ...safe, cables: safe.cables.filter((c) => c.id !== 'b2') };
    expect(pull(half)).toBe('Pull it out and Strip loses power.');
    expect(pull(half, { type: 'cable', id: 'b' })).toBe('Pull it out and Strip B may lose power. Nobody has written down where its other power socket goes.');
  });
  test('of the main switch’s plug costs more than the switch', () => {
    const plug = lost(sample, port('pdu', 'out-1'));
    expect(pullWords(sample, plug)).toBe(`Pull it out and Core switch loses power, and ${plug.cut.length} things lose the internet.`);
    expect(plug.cut).not.toContain('till-3');
    expect(pullWords(sample, lost(sample, port('ups', 'out-1')))).toMatch(/^Pull it out and Power strip and the 7 things it powers lose power, and \d+ things lose the internet\.$/);
  });
  test('of a battery backup’s own plug gives it a while', () => {
    expect(pullWords(sample, lost(sample, port('ups', 'in-1')))).toBe('Pull it out and Battery backup runs on its battery. Once that is flat, the 8 things it powers lose power.');
    expect(pullWords(sample, lost(sample, port('pack-ups', 'in-1')))).toBe('Pull it out and Packaging battery backup runs on its battery. Once that is flat, Packaging switch loses power.');
  });
  test('of one of two supplies says where the other comes from', () => {
    expect(pullWords(sample, lost(sample, port('ups', 'out-2')))).toBe('Brew server has another supply, from Wall socket 2, behind the rack, so it should stay on without this one.');
  });
  test('of a plug pack turns off the small thing it feeds', () => {
    const [[outlet], [plugPack]] = [ports('pdu', 'outlet'), ports('modem', 'dc')];
    const site = build([['strip', 'Strip', 'pdu'], ['box', 'Fibre box', 'modem']], [{ id: 'pack', a: portEnd('strip', outlet), b: portEnd('box', plugPack) }]);
    for (const of of [port('strip', outlet), port('box', plugPack), { type: 'cable', id: 'pack' } as const]) expect(pullWords(site, lost(site, of, emptyLive(site.id)))).toBe('Pull it out and Fibre box loses power.');
  });
});

test('every port and every cable of the sample has a whole sentence', () => {
  const of: Target[] = sample.cables.flatMap((c) => [{ type: 'cable' as const, id: c.id }, ...[c.a, c.b].flatMap((e) => (e.type === 'port' ? [{ type: 'port' as const, deviceId: e.deviceId, portId: e.portId }] : []))]);
  for (const t of of) {
    const words = says(sample, t as Asked);
    expect(words).not.toMatch(/undefined|null|Something not in the record|  |\. ,/);
    expect(words.length).toBeGreaterThan(20);
  }
});
