import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../../shared/library/index.ts';
import { makeGroup, makeTemplate } from '../../../shared/make.ts';
import type { Template } from '../../../shared/schema.ts';
import { dataGroups, jacks, powered } from './glance.ts';
import { find, without } from './search.ts';

const ids = (q: string): string[] => find(LIBRARY, q).types.map((t) => t.id);
const all = (q: string) => find(LIBRARY, q).types;
const lib = (id: string): Template => LIBRARY.find((t) => t.id === id)!;

describe('finding equipment', () => {
  it('gives everything back, in order, when nothing is asked', () => {
    expect(find(LIBRARY, '').types).toBe(LIBRARY);
    expect(find(LIBRARY, '  - ').types).toBe(LIBRARY);
  });

  it('finds gear by what it has: "48 poe"', () => {
    const found = all('48 poe');
    expect(found.length).toBeGreaterThan(4);
    // 40 copper and 8 fibre is 48 as well, and so is 48 with PoE out of 52.
    const sockets = (t: Template) => dataGroups(t).reduce((n, g) => n + g.count, 0);
    for (const t of found) {
      expect(jacks(t) === 48 || powered(t) === 48 || sockets(t) === 48 || /48/.test(t.model), t.id).toBe(true);
      expect(t.groups.some((g) => g.poe !== 'none'), t.id).toBe(true);
    }
    for (const t of found.slice(0, 5)) expect(jacks(t), t.id).toBe(48); // the plain answer comes before the clever one
    expect(ids('48 poe')).toContain('gen-switch-48-poe');
    expect(ids('48 poe')).toContain('ubnt-us-48-500w'); // PoE is not in its name
    expect(ids('48-port PoE switch')[0]).toBe('gen-switch-48-poe');
    expect(ids('poe 48')).toEqual(expect.arrayContaining(ids('48 poe')));
  });

  it('still calls it a 48-port switch when two copper uplinks make it 50', () => {
    const t = makeTemplate({ id: 't', maker: '', model: 'Big one', kind: 'switch', groups: [makeGroup({ id: 'a', kind: 'rj45', count: 48, rows: 2 }), makeGroup({ id: 'b', kind: 'rj45', count: 2, role: 'uplink' })] });
    expect(find([t], '48').types).toEqual([t]);
    expect(find([t], '50 port').types).toEqual([t]);
    expect(find([t], '24').types).toEqual([]);
  });

  it('finds gear by part of its name: "flex mini"', () => {
    expect(ids('flex mini')[0]).toBe('ubnt-usw-flex-mini');
    expect(ids('mini')).toContain('ubnt-usw-flex-mini');
    expect(ids('usw-24-poe')[0]).toBe('ubnt-usw-24-poe');
    expect(ids('usw 24 poe')[0]).toBe('ubnt-usw-24-poe');
    expect(ids('ubiquiti usw24poe')[0]).toBe('ubnt-usw-24-poe');
    expect(ids('T40')[0]).toBe('watchguard-t40');
  });

  it('finds gear by its sockets: "sfp"', () => {
    for (const t of all('sfp')) expect(t.groups.some((g) => g.kind === 'sfp'), t.id).toBe(true);
    expect(all('sfp').length).toBeGreaterThan(20);
    for (const t of all('sfp+')) expect(t.groups.some((g) => g.kind === 'sfp' && g.speed === 10_000), t.id).toBe(true);
    for (const t of all('sfp28')) expect(t.groups.some((g) => g.kind === 'sfp' && g.speed === 25_000), t.id).toBe(true);
    expect(ids('sfp28')).toContain('ubnt-efg');
    expect(ids('fibre')).toEqual(expect.arrayContaining(['gen-panel-fiber', 'gen-modem-fiber']));
    expect(ids('fiber')).toEqual(ids('fibre'));
  });

  it('understands speeds, heights and kinds however they are typed', () => {
    for (const q of ['2.5g', '2.5 gb', '2.5gbe', '2.5G']) for (const t of all(q)) expect(t.groups.some((g) => g.speed === 2500) || /2\.5g/i.test(t.model), `${q} ${t.id}`).toBe(true);
    for (const t of all('2u')) expect(t.units === 2 || /2u/i.test(t.model), t.id).toBe(true);
    expect(ids('2u')).toContain('gen-server-2u');
    for (const q of ['ap', 'wifi', 'access point']) expect(all(q).slice(0, 10).every((t) => t.kind === 'access-point'), q).toBe(true);
    expect(ids('nvr')).toContain('gen-recorder');
    expect(ids('ups')).toEqual(expect.arrayContaining(['gen-ups-2u']));
    expect(ids('10 inch')).toContain('gen-panel-12');
    expect(all('watchguard poe').every((t) => t.maker === 'WatchGuard' && t.groups.some((g) => g.poe !== 'none'))).toBe(true);
    expect(ids('8 port switch')).toContain('gen-switch-8');
    expect(all('poe++').every((t) => t.groups.some((g) => g.poe === 'bt'))).toBe(true);
  });

  it('takes a word for what a thing is before a model number that starts the same way', () => {
    const strip = makeTemplate({ id: 'x', maker: 'APC', model: 'AP7920B', kind: 'pdu' });
    const point = makeTemplate({ id: 'y', maker: 'Someone', model: 'Halo', kind: 'access-point' });
    expect(find([strip, point], 'ap').types.map((t) => t.id)).toEqual(['y', 'x']);
    expect(find([strip, point], 'apc ap').types.map((t) => t.id)).toEqual(['x']);
    expect(find([point, strip], 'ap79').types.map((t) => t.id)).toEqual(['x']);
  });

  it('knows gear by the names people use for it, not only the one on the box', () => {
    const makers = (q: string) => [...new Set(all(q).map((t) => t.maker))];
    expect(makers('unifi')).toEqual(['Ubiquiti']);
    expect(makers('tplink')).toEqual(['TP-Link']);
    expect(makers('dlink')).toEqual(['D-Link']);
    expect(find(LIBRARY, 'dlink').spelt).toBe('');
    expect(all('dream machine').every((t) => t.model.startsWith('UDM'))).toBe(true);
    expect(all('wifi 7')[0].kind).toBe('access-point');
    expect(all('wifi 7').every((t) => /7/.test(t.model))).toBe(true);
    expect(ids('Wi-Fi 6')).toContain('ubnt-u6-lr');
    for (const q of ['9200', 'catalyst 9200', 'cisco 9200']) { expect(all(q).length, q).toBeGreaterThan(3); expect(all(q).every((t) => t.model.startsWith('C9200')), q).toBe(true); }
    expect(ids('rack mount server')).toContain('gen-server-2u');
  });

  it('understands the plain words for a thing: "network switch", "ip phone"', () => {
    for (const q of ['network switch', 'ethernet switch']) expect(ids(q).toSorted(), q).toEqual(ids('switch').toSorted());
    for (const q of ['camera', 'network camera']) expect(ids(q)[0], q).toBe('gen-camera'); // before a camera recorder
    expect(ids('ip camera')[0]).toBe('gen-camera');
    expect(all('ip phone').length).toBeGreaterThan(0);
    expect(all('ip phone').every((t) => t.kind === 'phone')).toBe(true);
    expect(all('wifi router').every((t) => t.kind === 'router')).toBe(true);
    expect(ids('wireless router')).toEqual(expect.arrayContaining(['gen-router', 'ubnt-udr7']));
    expect(ids('modem')).toEqual(expect.arrayContaining(['gen-modem-cable', 'gen-modem-fiber']));
    expect(ids('power board')).toContain('gen-pdu-1u');
    expect(ids('in wall ap')).toContain('ubnt-u7-pro-wall');
  });

  it('knows what the sockets make of a thing', () => {
    expect(ids('cat6 patch panel')).toContain('gen-panel-24');
    expect(ids('cat6 patch panel')).not.toContain('gen-panel-fiber');
    const real = all('fibre').map((t) => t.groups.some((g) => g.kind === 'fiber'));
    expect(real.indexOf(false)).toBe(real.filter(Boolean).length); // real fibre sockets come before a slot that could take one
    expect(all('fibre switch').length).toBeGreaterThan(20);
    for (const t of all('fibre switch')) expect(t.groups.some((g) => g.kind === 'sfp' || g.kind === 'qsfp'), t.id).toBe(true);
    for (const t of all('dual psu server')) expect(t.kind === 'server' && t.groups.filter((g) => g.kind === 'inlet').reduce((n, g) => n + g.count, 0) > 1, t.id).toBe(true);
    expect(ids('dual psu server')).toContain('gen-server-2u');
  });

  it('knows a battery backup by its VA, and a PoE switch by its watts', () => {
    for (const q of ['1500va', '1500 VA']) { expect(all(q).length, q).toBeGreaterThan(3); expect(all(q).every((t) => t.kind === 'ups' && t.model.includes('1500')), q).toBe(true); }
    expect(ids('150w')).toEqual(['ubnt-us-8-150w', 'ubnt-us-16-150w']);
  });

  it('puts gear from just that maker first', () => {
    const [meraki, cisco] = [makeTemplate({ id: 'm', maker: 'Cisco Meraki', model: 'MS1', kind: 'switch' }), makeTemplate({ id: 'c', maker: 'Cisco', model: 'C1', kind: 'switch' })];
    expect(find([meraki, cisco], 'cisco').types.map((t) => t.id)).toEqual(['c', 'm']);
  });

  it('counts power outlets the way they are sold', () => {
    const strip = lib('gen-pdu-1u');
    for (const q of ['8 way', '8-way powerboard', '8 outlets', '8 outlet pdu', '8 pdu']) expect(ids(q), q).toContain(strip.id);
    expect(ids('6 way powerboard')).not.toContain(strip.id);
  });

  it('keeps a U6+ apart from a U6', () => {
    expect(ids('u6+')[0]).toBe('ubnt-u6-plus');
    expect(ids('u6+')).not.toContain('ubnt-u6-lr');
    expect(ids('u6').length).toBeGreaterThan(4);
  });

  it('knows the codes gear gives itself', () => {
    expect(ids('US8P60')[0]).toBe('ubnt-us-8-60w');
    expect(ids('USL24P')[0]).toBe('ubnt-usw-24-poe');
  });

  it('forgives a slip, and says what it looked for instead', () => {
    const { types, spelt } = find(LIBRARY, 'watchgaurd');
    expect(spelt).toBe('watchguard');
    expect(types.length).toBeGreaterThan(5);
    expect(find(LIBRARY, 'ubiqiti 48').spelt).toBe('ubiquiti 48');
    expect(find(LIBRARY, 'qqqqqq')).toEqual({ types: [], spelt: '' });
    expect(find(LIBRARY, '9000 poe').types).toEqual([]);
  });

  it('offers the rest of a search when one word of it fits nothing', () => {
    expect(all('managed switch')).toEqual([]);
    expect(without(LIBRARY, 'managed switch')).toEqual({ text: 'switch', n: all('switch').length });
    expect(without(LIBRARY, 'Managed 24-port PoE qqqq')).toEqual({ text: '24-port poe', n: all('24-port poe').length });
    expect(without(LIBRARY, 'qqqq')).toBeNull();
    expect(without(LIBRARY, 'ubiquiti phone')).toBeNull(); // both are here, only not together
  });

  it('finds what people made themselves', () => {
    const mine = makeTemplate({ id: 't_1', maker: 'Boerderij', model: 'Tapkast 12', kind: 'other', custom: true, groups: [makeGroup({ id: 'a', kind: 'rj45', count: 12 })] });
    expect(find([...LIBRARY, mine], 'tapkast').types).toEqual([mine]);
    expect(find([...LIBRARY, mine], '12 boerderij').types).toEqual([mine]);
  });

  it('keeps up with typing when there are many hundreds of types', () => {
    const many = Array.from({ length: 4 }, (_, k) => LIBRARY.map((t) => ({ ...t, id: `${t.id}-${k}` }))).flat();
    find(many, 'warm up');
    const start = performance.now();
    for (const q of ['4', '48', '48 p', '48 po', '48 poe', 'fl', 'flex', 'flex mini']) find(many, q);
    expect((performance.now() - start) / 8).toBeLessThan(25);
  });
});
