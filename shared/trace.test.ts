// The network as a whole: the lines the internet comes in on, what is and isn't part of it, and what stops when something comes out.
import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { portsOf } from './faceplate.ts';
import { whyNotJoin } from './joins.ts';
import { findModel } from './library/index.ts';
import { consolePort, usb } from './library/parts.ts';
import { waiting } from './live/heavy.ts';
import { dice } from './live/muddle.ts';
import { cord, device, siteOf } from './live/test-kit.ts';
import { endKey, isPanel, lookup, otherEnd, portInfo } from './lookup.ts';
import { internetEnd, makeCable, makeGroup, makeTemplate, placeEnd, portEnd } from './make.ts';
import type { Cable, CableEnd, Device, PortGroup, Site, Template } from './schema.ts';
import { dependsOn, dependsOnCable, followFrom, networkMap, pathToInternet } from './trace.ts';
import { DEVICE_KINDS, isPowerPort } from './words.ts';

const everyday = siteOf([]).templates;
/** A switch that can be set up through a console socket, or through a USB one that says so. */
const MANAGED: Template = { ...everyday['gen-switch-24'], id: 'managed', groups: [...everyday['gen-switch-24'].groups, consolePort(), usb(1, { id: 'usbcon', labels: ['USB console'] })] };
const PANEL = device('panel', 'patch-panel');
const gear = [
  device('fw', 'firewall'), device('sw', 'switch', { templateId: 'managed' }), device('sw2', 'switch', { templateId: 'managed' }), PANEL,
  device('server', 'server'), device('pc', 'computer'), device('nbn', 'modem'), device('lte', 'modem', { templateId: 'gen-modem-mobile' }),
];
const wired = (...cables: Cable[]): Site => siteOf(gear, { cables, templates: { ...everyday, managed: MANAGED } });
/** The same site with this cable gone, or this device and everything that was plugged into it. */
const without = (site: Site, id: string): Site => ({
  ...site, devices: site.devices.filter((d) => d.id !== id), cables: site.cables.filter((c) => c.id !== id && ![c.a, c.b].some((e) => e.type === 'port' && e.deviceId === id)),
});
const parentOf = (site: Site, id: string): string | undefined => networkMap(site).parent.get(id)?.deviceId;

describe('two lines from the internet into one device', () => {
  const FIBRE = cord('fw/wan-1', 'Internet: fibre', { id: 'fibre' });
  const MOBILE = cord('fw/wan-2', 'Internet: 4G', { id: '4g' });
  const inside = [cord('fw/lan-1', 'sw/lan-24', { id: 'up' }), cord('sw/lan-1', 'pc/lan-1')];
  const both = wired(FIBRE, MOBILE, ...inside);

  it('cut nothing off while one of them is left', () => {
    expect([dependsOnCable(both, 'fibre'), dependsOnCable(both, '4g')]).toEqual([[], []]);
    expect(dependsOnCable(without(both, 'fibre'), '4g')).toEqual(['fw', 'sw', 'pc']);
    expect(dependsOnCable(both, 'up')).toEqual(['sw', 'pc']);
    expect(dependsOn(both, 'fw')).toEqual(['sw', 'pc']);
  });
  it('both have light coming in, whichever end was written down first', () => {
    const { flow } = networkMap(wired(FIBRE, cord('Internet: 4G', 'fw/wan-2', { id: '4g' }), ...inside));
    expect([flow.get('fibre'), flow.get('4g'), flow.get('up')]).toEqual([-1, 1, 1]);
  });
  it('are both known, and the way out is the main one, whichever was written down first', () => {
    for (const site of [both, wired(...inside, MOBILE, FIBRE)]) {
      expect(networkMap(site).lines.get('fw')?.map((x) => x.text)).toEqual(['Internet: fibre', 'Internet: 4G']);
      expect(networkMap(site).entries.get('fw')).toMatchObject({ text: 'Internet: fibre', portId: 'wan-1', cables: ['fibre'] });
      const path = pathToInternet(site, 'pc');
      expect([path.service, path.cables.at(-1), path.stops.at(-1)]).toEqual(['Internet: fibre', 'fibre', { deviceId: 'fw', up: 'wan-1', down: 'lan-1' }]);
    }
  });

  /** What is printed on the port of the main line, with a line in each of these, recorded in this order and the other way round. */
  const mainOf = (maker: string, model: string, printed: string[]): string[] => [printed, [...printed].reverse()].map((names) => {
    const t = maker ? findModel(maker, model) as Template : everyday[model];
    const cables = names.map((name) => makeCable({ a: portEnd('box', [...portsOf(t).values()].find((p) => p.label === name)?.id ?? ''), b: internetEnd(name) }));
    return networkMap(siteOf([device('box', t.kind, { templateId: t.id })], { templates: { [t.id]: t }, cables })).entries.get('box')?.text ?? '';
  });
  it.each<[string, string, string[], string]>([
    ['', 'gen-firewall-1u', ['WAN 1', 'WAN 2'], 'WAN 1'],
    ['', 'gen-firewall-1u', ['LAN 1', 'WAN 2'], 'WAN 2'],
    ['Fortinet', 'FortiGate 60F', ['WAN2', 'WAN1'], 'WAN1'], // printed in that order
    ['Fortinet', 'FortiGate 60F', ['USB', 'WAN2'], 'WAN2'], // a 4G stick is the backup
    ['TP-Link', 'ER605', ['USB', '2'], '2'], // whatever the port is
    ['SonicWall', 'TZ270', ['X2/WAN', 'X1/WAN'], 'X1/WAN'],
    ['Sophos', 'XGS 107', ['1/LAN', '2/WAN'], '2/WAN'],
    ['Ubiquiti', 'UDM-Pro', ['10 WAN', '9 WAN'], '9 WAN'],
    ['', 'gen-switch-24', ['12', 'SFP 2', '3'], 'SFP 2'],
    ['', 'gen-switch-24', ['12', '3'], '3'],
    ['', 'gen-server-1u', ['Remote', 'NIC 4'], 'NIC 4'],
  ])('%s %s with lines in %j goes by %s', (maker, model, printed, main) => expect(mainOf(maker, model, printed)).toEqual([main, main]));

  it('stand for themselves behind a patch panel, until the panel goes', () => {
    const site = wired(
      cord('fw/wan-1', 'panel/p-1', { id: 'lead-1' }), cord('panel/p-1/back', 'Internet: fibre', { id: 'street-1' }),
      cord('Internet: 4G', 'panel/p-2/back', { id: 'street-2' }), cord('fw/wan-2', 'panel/p-2', { id: 'lead-2' }), ...inside,
    );
    for (const id of ['lead-1', 'street-1', 'lead-2', 'street-2']) expect(dependsOnCable(site, id), id).toEqual([]);
    expect(dependsOnCable(without(site, 'street-2'), 'lead-1')).toEqual(['fw', 'sw', 'pc']);
    expect(dependsOn(site, 'panel')).toEqual(['fw', 'sw', 'pc']);
    const { flow, entries } = networkMap(site);
    expect(['street-1', 'lead-1', 'street-2', 'lead-2'].map((id) => flow.get(id))).toEqual([-1, -1, 1, -1]);
    expect(entries.get('fw')).toMatchObject({ portId: 'wan-1', cables: ['lead-1', 'street-1'], panels: ['panel'] });
  });
  it('are no lines at all when the cable only comes back to the same device', () => {
    const round = wired(cord('fw/wan-1', 'panel/p-1'), cord('panel/p-1/back', 'panel/p-2/back'), cord('panel/p-2', 'fw/wan-2'), ...inside);
    const m = networkMap(round);
    expect([m.lines.size, m.entries.size, m.parent.size, m.flow.size, m.extra.length]).toEqual([0, 0, 0, 0, 0]);
    const street = networkMap(wired(cord('Internet: fibre', 'panel/p-1'), cord('panel/p-1/back', 'Internet: 4G')));
    expect([street.lines.size, street.flow.size]).toEqual([0, 0]);
  });

  const boxes = [cord('nbn/fiber-1', 'Internet: fibre'), cord('lte/ant-1', 'Internet: 4G')];
  const [toFibre, toMobile] = [cord('fw/wan-1', 'nbn/data-1', { id: 'to-fibre' }), cord('lte/lan-1', 'fw/wan-2', { id: 'to-4g' })];
  it('follow the same rule when each has a box of its own', () => {
    for (const cables of [[...boxes, toFibre, toMobile], [toMobile, toFibre, ...[...boxes].reverse()]]) {
      const site = wired(...cables, ...inside);
      expect(parentOf(site, 'fw')).toBe('nbn');
      expect(pathToInternet(site, 'pc').service).toBe('Internet: fibre');
      expect([networkMap(site).children.get('nbn'), networkMap(site).children.get('lte')]).toEqual([['fw'], undefined]);
      expect(networkMap(site).extra).toEqual([]);
      expect(['to-fibre', 'to-4g'].map((id) => networkMap(site).flow.get(id))).toEqual([-1, 1]);
      expect([dependsOn(site, 'nbn'), dependsOnCable(site, 'to-fibre'), dependsOnCable(site, 'to-4g')]).toEqual([[], [], []]);
    }
  });
  it('keep the same main one with a box or two in front of it, however short the way by the other is', () => {
    const between = [cord('nbn/data-1', 'sw2/lan-1'), cord('sw2/lan-2', 'fw/wan-1', { id: 'to-fibre' })];
    for (const fibre of [[toFibre], between]) for (const mobile of [[MOBILE], [boxes[1], toMobile]]) {
      const cables = [boxes[0], ...fibre, ...mobile, ...inside];
      for (const site of [wired(...cables), wired(...[...cables].reverse())]) {
        const path = pathToInternet(site, 'pc');
        expect([path.service, path.stops.map((x) => x.deviceId)]).toEqual(['Internet: fibre', ['pc', 'sw', 'fw', ...(fibre === between ? ['sw2'] : []), 'nbn']]);
        expect(path.stops[2]).toEqual({ deviceId: 'fw', up: 'wan-1', down: 'lan-1' });
        expect(site.cables.filter((c) => !networkMap(site).flow.has(c.id))).toEqual([]);
        expect(site.cables.filter((c) => dependsOnCable(site, c.id).includes('fw'))).toEqual([]);
        expect(networkMap(site).extra).toEqual([]);
      }
    }
  });
  it('have only the backup left when nothing comes in on the main port', () => {
    const dead = [cord('nbn/data-1', 'sw2/lan-1'), cord('sw2/lan-2', 'fw/wan-1')]; // nobody wrote down where the box gets it from
    const site = wired(...dead, MOBILE, ...inside);
    expect([pathToInternet(site, 'pc').service, pathToInternet(site, 'nbn').stops.map((x) => x.deviceId)]).toEqual(['Internet: 4G', ['nbn', 'sw2', 'fw']]);
    expect(dependsOnCable(site, '4g').sort()).toEqual(['fw', 'nbn', 'pc', 'sw', 'sw2']);
    expect(pathToInternet(wired(cord('fw/wan-1', 'sw2/lan-1'), cord('sw2/lan-2', 'fw/lan-2'), MOBILE), 'sw2').service).toBe('Internet: 4G');
  });
  it('light up the port made for the internet when only one of them has a box', () => {
    for (const lead of [toFibre, cord('nbn/data-1', 'fw/wan-1', { id: 'to-fibre' })]) {
      const site = wired(MOBILE, boxes[0], lead, ...inside);
      expect(networkMap(site).flow.get('to-fibre')).toBe(lead.a === toFibre.a ? -1 : 1);
      expect(dependsOnCable(site, '4g')).toEqual([]);
    }
  });
});

describe('gear that waits for the internet from its WAN ports', () => {
  it('stops waiting when that would take for ever, and everything still has a way out', () => {
    // Pairs of switches that each wait for the other's 1,000 WAN ports in turn, one pair behind another.
    const site = waiting(3, 1000, 2000);
    const start = performance.now();
    const map = networkMap(site);
    expect(performance.now() - start).toBeLessThan(1500);
    expect(map.way.size).toBe(site.devices.length);
    expect(pathToInternet(site, 'b2').stops.map((s) => s.deviceId)).toEqual(['b2', 'a1', 'a0', 'x3', 'x2', 'x1', 'x0', 'root']);
  });
});

describe('two leads between the same gear', () => {
  it('have the uplink as the main one, whichever was written down first', () => {
    const leads = [cord('sw/lan-3', 'sw2/lan-9', { id: 'copper' }), cord('sw/sfp-1', 'sw2/sfp-1', { id: 'fast' })];
    for (const pair of [leads, [...leads].reverse()]) {
      const m = networkMap(wired(cord('sw/lan-1', 'Internet: fibre'), ...pair));
      expect(m.parent.get('sw2')?.link.cables).toEqual(['fast']);
      expect(m.extra.map((k) => k.cables)).toEqual([['copper']]);
    }
  });
});

describe('a console lead', () => {
  const NET = cord('sw/lan-1', 'Internet: fibre');
  const LEAD = cord('server/nic-1', 'sw/lan-2', { id: 'net' });
  const consoles: [string, Cable[]][] = [
    ['from USB', [cord('server/usb-1', 'sw/con-1', { id: 'con' })]],
    ['from USB, written down from the other end', [cord('sw/con-1', 'server/usb-1', { id: 'con' })]],
    ['to a USB socket that is one', [cord('server/usb-1', 'sw/usbcon-1', { id: 'con' })]],
    ['from a network port', [cord('server/nic-2', 'sw/con-1', { id: 'con' })]],
    ['through a patch panel', [cord('server/nic-2', 'panel/p-1/back', { id: 'con' }), cord('panel/p-1', 'sw/con-1')]],
    ['that only the kind of cable gives away, as in a spreadsheet', [cord('server/nic-2', 'sw/lan-3', { id: 'con', kind: 'console' })]],
  ];
  it.each(consoles)('%s is no way to the internet', (_, con) => {
    const site = wired(NET, LEAD, ...con);
    expect(dependsOnCable(site, 'net')).toEqual(['server']);
    expect(dependsOnCable(site, 'con')).toEqual([]);
    const only = wired(NET, ...con);
    expect(pathToInternet(only, 'server').stops).toEqual([]);
    expect([networkMap(only).links, networkMap(only).flow.has('con')]).toEqual([[], false]);
  });
  it('is neither a loop nor a second way round', () => {
    const between = (...cables: Cable[]) => networkMap(wired(NET, cord('sw/lan-24', 'sw2/lan-24', { id: 'net' }), ...cables));
    for (const con of [cord('sw2/usb-1', 'sw/con-1'), cord('sw2/lan-9', 'sw/con-1'), cord('sw/con-1', 'sw2/con-1'), cord('sw/lan-9', 'sw2/lan-9', { kind: 'console' })]) {
      const m = between(con);
      expect([m.extra, m.links.length, m.flow.size], con.id).toEqual([[], 1, 2]);
    }
    expect(between(cord('sw/lan-9', 'sw2/lan-9')).extra).toHaveLength(1); // a network lead is
  });
  it('from the street is no line either', () => {
    const m = networkMap(wired(cord('sw/con-1', 'Internet: dial-in'), cord('sw2/lan-1', 'Internet: serial', { kind: 'console' })));
    expect([m.lines.size, m.parent.size, m.flow.size]).toEqual([0, 0, 0]);
  });
  it.each<[string, PortGroup['kind'], PortGroup['role'], string]>([
    ['COM (USB)', 'usb', 'management', 'is one'], // as Sophos has it
    ['Console', 'rj45', 'management', 'is one'],
    ['Mgmt', 'rj45', 'management', 'is none'],
    ['Console 2', 'rj45', 'lan', 'is none'], // a games console, and so is what the patch panel says
  ])('from a socket named %s (%s, %s) %s', (label, kind, role, answer) => {
    const drawn = (id: string, from: Template, ...groups: PortGroup[]): Template => ({ ...from, id, groups: [...from.groups, ...groups] });
    const site = siteOf([device('sw', 'switch', { templateId: 'odd' }), device('panel', 'patch-panel', { templateId: 'home' }), device('box', 'tv')], {
      templates: {
        ...everyday, odd: drawn('odd', everyday['gen-switch-24'], makeGroup({ id: 'x', kind, count: 1, labels: [label], role })),
        home: drawn('home', everyday['gen-panel-24'], makeGroup({ id: 'x', kind: 'rj45', count: 1, labels: ['Games console'] })),
      },
      cables: [NET, cord('sw/x-1', 'panel/x-1'), cord('panel/x-1/back', 'box/lan-1')],
    });
    expect(networkMap(site).parent.has('box')).toBe(answer === 'is none');
  });
  it('is not mistaken for a 4G stick, which goes in a USB port too', () => {
    const t = findModel('Fortinet', 'FortiGate 60F') as Template;
    const site = siteOf([device('fw', 'firewall', { templateId: t.id }), device('stick', 'modem', { templateId: 'stick' }), device('pc', 'computer')], {
      templates: { ...everyday, [t.id]: t, stick: makeTemplate({ id: 'stick', maker: '', model: '4G stick', kind: 'modem', groups: [usb(1), makeGroup({ id: 'air', kind: 'coax', count: 1, role: 'wan' })] }) },
      cables: [cord('stick/air-1', 'Internet: 4G'), cord('stick/usb-1', 'fw/usb-1', { id: 'stick' }), cord('fw/lan-1', 'pc/lan-1')],
    });
    expect(pathToInternet(site, 'pc').service).toBe('Internet: 4G');
    expect(dependsOnCable(site, 'stick')).toEqual(['fw', 'pc']);
    const straightIn = siteOf([device('fw', 'firewall', { templateId: t.id })], { templates: { [t.id]: t }, cables: [cord('fw/usb-1', 'Internet: 4G')] });
    expect(networkMap(straightIn).entries.get('fw')?.portId).toBe('usb-1');
  });
});

describe('a patch panel', () => {
  it('takes everything patched through it along when it goes', () => {
    const site = demoSite();
    const { parent } = networkMap(site);
    const panels = site.devices.filter(isPanel).map((p) => ({ said: dependsOn(site, p.id), really: [...parent.keys()].filter((id) => !networkMap(without(site, p.id)).parent.has(id)) }));
    expect(panels.map((p) => p.said.length)).toEqual([16, 7, 4]);
    for (const p of panels) expect(p.said).toEqual(p.really);
  });
  it('takes nothing along that has another way round it, or never had a way out', () => {
    const site = wired(
      cord('fw/wan-1', 'Internet: fibre'), cord('fw/lan-1', 'panel/p-1'), cord('panel/p-1/back', 'sw/lan-24'), cord('fw/lan-2', 'sw2/lan-24'),
      cord('sw/lan-1', 'server/nic-1'), cord('sw2/lan-1', 'server/nic-2'), cord('sw/lan-2', 'pc/lan-1'), cord('panel/p-9', 'nbn/data-1'),
    );
    expect(dependsOn(site, 'panel')).toEqual(['sw', 'pc']);
    expect(dependsOn(wired(cord('fw/wan-1', 'Internet: fibre')), 'panel')).toEqual([]);
  });
});

/* ------------------------------------------------------------------ made-up sites, checked by a search that is too simple to be wrong */

const BOX = makeTemplate({ id: 'box', maker: '', model: 'Box', kind: 'other', groups: [
  makeGroup({ id: 'wan', kind: 'rj45', count: 2, prefix: 'WAN ', role: 'wan' }), makeGroup({ id: 'lan', kind: 'rj45', count: 3 }), makeGroup({ id: 'up', kind: 'sfp', count: 1, role: 'uplink' }),
  usb(1), consolePort(), makeGroup({ id: 'out', kind: 'outlet', count: 1 }), makeGroup({ id: 'in', kind: 'inlet', count: 1 })] });
const JACKS = makeTemplate({ id: 'jacks', maker: '', model: 'Panel', kind: 'patch-panel', groups: [makeGroup({ id: 'p', kind: 'rj45', count: 8 })] });
const KINDS: Device['kind'][] = ['firewall', 'switch', 'switch', 'access-point', 'server', 'camera'];

/** A few boxes and two patch panels, with runs between whatever fits together: lines, loops, console leads, power, and some that stop half way. */
function madeUp(seed: number): Site {
  const d = dice(seed);
  const boxes = Array.from({ length: 2 + d.under(5) }, (_, i) => device(`d${i}`, d.pick(KINDS), { templateId: 'box' }));
  const panels = ['p0', 'p1'].map((id) => device(id, 'patch-panel', { templateId: 'jacks' }));
  const ports = boxes.flatMap((x) => [...portsOf(BOX).values()].map((p) => ({ end: portEnd(x.id, p.id), kind: p.kind })));
  const jacks = panels.flatMap((x) => [...portsOf(JACKS).keys()].map((p) => [portEnd(x.id, p), portEnd(x.id, p, 'back')]));
  const take = <T>(from: T[]): T => from.splice(d.under(from.length), 1)[0];
  const cables: Cable[] = [];
  for (let i = 2 + d.under(10 * boxes.length); i > 0 && ports.length > 1; i--) {
    const near = take(ports);
    const far = d.chance(0.15) ? { end: internetEnd(`Line ${i}`), kind: near.kind } : d.chance(0.05) ? { end: placeEnd('Wall'), kind: near.kind } : take(ports);
    if (far.end.type === 'port' && whyNotJoin(near.kind, far.kind)) continue;
    const through = Array.from({ length: Math.min(d.pick([0, 0, 1, 1, 2]), jacks.length) }, () => take(jacks)).flatMap((j) => (d.chance(0.5) ? j : [...j].reverse()));
    const stops: CableEnd[] = [near.end, ...through, far.end];
    for (let k = 0; k < stops.length; k += 2) {
      const [a, b] = d.chance(0.5) ? [stops[k], stops[k + 1]] : [stops[k + 1], stops[k]];
      if (d.chance(0.96)) cables.push(makeCable({ id: `c${cables.length}`, a, b, kind: d.chance(0.04) ? 'console' : 'cat6' }));
    }
  }
  return siteOf([...boxes, ...panels], { templates: { box: BOX, jacks: JACKS }, cables });
}

/** Lets the internet run in from the street, down every cable and out of every port. Gives the devices it gets to, and which way it went through each cable before the first of them. */
function flood(site: Site): { online: Set<string>; lines: Map<string, 1 | -1> } {
  const { device: at, cableAt } = lookup(site);
  const online = new Set<string>();
  const lines = new Map<string, 1 | -1>();
  type Jack = Extract<CableEnd, { type: 'port' }>;
  const isShut = (e: Jack): boolean => { const kind = portInfo(site, e.deviceId, e.portId)?.kind ?? 'outlet'; return isPowerPort(kind) || kind === 'console'; };
  const out = (from: Jack, street: [string, 1 | -1][] | null): void => { const c = cableAt.get(endKey(from.deviceId, from.portId, from.side)); if (c) along(c, otherEnd(c, from) === c.b ? 1 : -1, street); };
  /** `street` is every cable so far, for as long as it has not come to a device. */
  const along = (c: Cable, way: 1 | -1, street: [string, 1 | -1][] | null): void => {
    const to = way === 1 ? c.b : c.a;
    if (c.kind === 'console' || to.type !== 'port') return;
    const passed = street && [...street, [c.id, way] as [string, 1 | -1]];
    const d = at.get(to.deviceId) as Device;
    if (isPanel(d)) { out({ ...to, side: to.side === 'front' ? 'back' : 'front' }, passed); return; }
    if (isShut(to)) return;
    for (const [id, w] of passed ?? []) lines.set(id, w);
    if (online.has(d.id)) return;
    online.add(d.id);
    if (DEVICE_KINDS[d.kind].forwards) for (const portId of portsOf(BOX).keys()) { const e: Jack = { type: 'port', deviceId: d.id, portId, side: 'front' }; if (!isShut(e)) out(e, null); }
  };
  for (const c of site.cables) { if (c.a.type === 'internet') along(c, 1, []); if (c.b.type === 'internet') along(c, -1, []); }
  return { online, lines };
}

describe('three hundred made-up sites', () => {
  const sites = Array.from({ length: 300 }, (_, i) => madeUp(i + 1));
  const sorted = (ids: Iterable<string>): string[] => [...ids].sort();

  it('agree with a simple search on who has the internet, and on who loses it when a cable, a device or a panel is really taken out', () => {
    const seen = { lines: 0, two: 0, extra: 0, console: 0, panels: 0, cables: 0 };
    for (const [i, site] of sites.entries()) {
      const { online } = flood(site);
      const m = networkMap(site);
      expect(sorted(m.parent.keys()), `site ${i + 1}`).toEqual(sorted(online));
      const lost = (id: string): string[] => { const left = flood(without(site, id)).online; return sorted(online).filter((x) => x !== id && !left.has(x)); };
      for (const c of site.cables) { const cut = lost(c.id); expect(sorted(dependsOnCable(site, c.id)), `site ${i + 1}, cable ${c.id}`).toEqual(cut); if (cut.length) seen.cables++; }
      for (const d of site.devices) { const cut = lost(d.id); expect(sorted(dependsOn(site, d.id)), `site ${i + 1}, ${d.kind} ${d.id}`).toEqual(cut); if (cut.length && isPanel(d)) seen.panels++; }
      seen.lines += m.entries.size; seen.two += [...m.lines.values()].filter((x) => x.length > 1).length; seen.extra += m.extra.length;
      seen.console += site.cables.filter((c) => c.kind === 'console' || [c.a, c.b].some((e) => e.type === 'port' && e.portId === 'con-1')).length;
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `made-up sites with ${what}`).toBeGreaterThan(50); // or they prove nothing
  });

  it('have light in along every line, and down every cable that something hangs on', () => {
    for (const [i, site] of sites.entries()) {
      const { flow } = networkMap(site);
      for (const [id, way] of flood(site).lines) expect(flow.get(id), `site ${i + 1}, cable ${id}`).toBe(way);
      for (const c of site.cables) if (dependsOnCable(site, c.id).length) expect(flow.has(c.id), `site ${i + 1}, cable ${c.id}`).toBe(true);
    }
  });

  it('have a way out along real cables, by the port made for the internet when it comes in there, and the shortest one when it doesn’t', () => {
    const seen = { made: 0, pastItsOwnLine: 0, shortest: 0 };
    for (const [i, site] of sites.entries()) {
      const m = networkMap(site);
      const stops = (id: string) => pathToInternet(site, id).stops;
      /** Every port the internet comes in by with the device itself out of the picture, and what is on the other end of it. */
      const waysIn = new Map([...m.parent.keys()].map((id) => {
        const { online } = flood(without(site, id));
        const links = (m.linksOf.get(id) ?? []).map((k) => (k.a.deviceId === id ? { port: k.a.portId, to: k.b.deviceId } : { port: k.b.portId, to: k.a.deviceId }));
        return [id, [...(m.lines.get(id) ?? []).map((x) => ({ port: x.portId, to: '' })), ...links.filter((x) => online.has(x.to) && DEVICE_KINDS[(lookup(site).device.get(x.to) as Device).kind].forwards)]];
      }));
      const first = (id: string) => ['wan-1', 'wan-2'].flatMap((port) => waysIn.get(id)?.filter((x) => x.port === port) ?? [])[0];
      for (const [id, ways] of waysIn) {
        const [way, best, where] = [stops(id), first(id), `site ${i + 1}, ${id}`];
        way.forEach((s, n) => expect(followFrom(site, { deviceId: s.deviceId, portId: s.up as string }).end, where).toMatchObject(way[n + 1] ? { deviceId: way[n + 1].deviceId, portId: way[n + 1].down } : { type: 'internet' }));
        if (!best) { expect(way.length, where).toBe(1 + Math.min(...ways.map((x) => (x.to ? stops(x.to).length : 0)))); seen.shortest++; continue; }
        // Gear can hold out for other gear that holds out for it, so this only goes when everything past that port goes by its own best one.
        if (best.to && stops(best.to).some((s) => ![undefined, s.up].includes(first(s.deviceId)?.port))) continue;
        expect(way[0].up, where).toBe(best.port);
        seen.made++; if (best.to && m.lines.has(id)) seen.pastItsOwnLine++;
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `ways out in made-up sites: ${what}`).toBeGreaterThan(20);
  });

  it('have the same main lines and ways out however the cables were written down', () => {
    const ways = (site: Site) => { const m = networkMap(site); return { lines: sorted([...m.lines].map(([id, x]) => `${id}: ${x.map((y) => y.portId)}`)), up: sorted([...m.way].map(([id, p]) => `${id}: ${p?.link.id}`)) }; };
    for (const [i, site] of sites.entries()) {
      const d = dice(i);
      const cables = site.cables.map((c) => ({ c: d.chance(0.5) ? c : { ...c, a: c.b, b: c.a }, at: d.under(1e6) })).sort((a, b) => a.at - b.at).map((x) => x.c);
      expect(ways({ ...site, cables }), `site ${i + 1}`).toEqual(ways(site));
    }
  });
});
