// Fills every private corner of a site with a word of its own, then checks exactly which ones come out the other side.
import { describe, expect, it } from 'vitest';
import { demoLive } from '../shared/demo/live.ts';
import { demoSite } from '../shared/demo/site.ts';
import { portLight } from '../shared/light.ts';
import { deviceLive, matchHosts } from '../shared/live.ts';
import { portsOf, templateOf } from '../shared/lookup.ts';
import { emptyLive, internetEnd, makeCable, makeDevice, makeGroup, makePhoto, makeRack, makeSite, makeTemplate, placeEnd, portEnd } from '../shared/make.ts';
import { Site, SiteLive, type Host, type Neighbour, type SwitchPort } from '../shared/schema.ts';
import { host as aHost, report } from './testkit.ts';
import { trimForSharing } from './trim.ts';

const words = new Set<string>();
/** A word that can be looked for afterwards. */
const w = (word: string): string => { words.add(word); return word; };

const template = makeTemplate({ id: 't1', maker: w('typeMaker'), model: w('typeModel'), kind: 'switch', source: w('https://example.com/typeSource'), groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 8 })] });
const site: Site = Site.parse(makeSite({
  id: 's1', name: w('siteName'), code: w('siteCode'), address: w('siteAddress'), notes: w('siteNotes'), version: 4,
  rooms: [{ id: 'r1', name: w('roomName') }], racks: [makeRack({ id: 'k1', name: w('rackName'), roomId: 'r1', notes: w('rackNotes') })], templates: { t1: template },
  devices: [
    makeDevice({
      id: 'd1', name: w('deviceName'), templateId: 't1', kind: 'switch', place: { type: 'rack', rackId: 'k1', u: 1, offset: 0, side: 'front' }, status: 'flagged', flag: w('deviceFlag'), ip: w('10.20.0.1'), mac: w('00:00:5e:00:53:01'),
      hostname: w('deviceHostname'), serial: w('deviceSerial'), firmware: w('deviceFirmware'), asset: w('deviceAsset'), link: w('https://deviceLink.example'), notes: w('deviceNotes'), watch: true,
      ports: { 'lan-1': { label: w('portLabel'), vlan: w('portVlan'), note: w('portNote'), off: true } },
    }),
    makeDevice({ id: 'd2', name: w('farDeviceName'), templateId: 't1', kind: 'switch', place: { type: 'room', roomId: 'r1', spot: w('deviceSpot') }, ip: w('10.20.0.2') }),
  ],
  cables: [
    makeCable({ id: 'c1', a: portEnd('d1', 'lan-1'), b: portEnd('d2', 'lan-1'), label: w('cableLabel'), flag: w('cableFlag'), notes: w('cableNotes'), color: '#c93a2f', origin: 'network' }),
    makeCable({ id: 'c2', a: portEnd('d1', 'lan-2'), b: placeEnd(w('farEndPlace')) }), makeCable({ id: 'c3', a: portEnd('d1', 'lan-3'), b: internetEnd(w('farEndInternet')) }),
  ],
  photos: [makePhoto({ id: 'photoId', on: { type: 'site' }, width: 1, height: 1, caption: w('photoCaption'), by: w('photoBy') })],
}));
words.add('photoId');

const host = (n: number, who: string): Host => ({
  ...aHost(n), key: w(`${who}Key`), mac: w(`00:00:5e:00:53:0${n}`), ips: [w(`10.20.0.${n}`)], name: w(`${who}Name`), names: [{ source: 'mdns', name: w(`${who}OtherName`) }], maker: w(`${who}Maker`), model: w(`${who}Model`),
  system: w(`${who}System`), because: [w(`${who}Because`)], services: [{ port: 80, proto: 'tcp', name: w(`${who}Service`), detail: w(`${who}ServiceDetail`) }], link: w(`${who}Link`), wifiVia: 'recordedKey',
});
const port = (n: number, who: string): SwitchPort => ({
  index: n, name: w(`${who}PortName`), alias: w(`${who}PortAlias`), number: n, kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, watts: 4, poe: 'at', vlan: w(`${who}PortVlan`), macs: [w(`00:00:5e:00:53:0${n}`)],
  neighbour: { source: 'lldp', name: `${who}Name`, port: w(`${who}NeighbourPort`), mac: '', ip: '', about: w(`${who}NeighbourAbout`) }, errors: 3,
});
const { hosts: _h, switches: _s, links: _l, ...scan } = report();
const live: SiteLive = SiteLive.parse({
  ...emptyLive('s1'),
  hosts: [host(1, 'recorded'), host(3, 'stranger'), host(4, 'hidden')],
  switches: [
    { hostKey: 'recordedKey', name: w('switchName'), maker: w('switchMaker'), model: w('switchModel'), serial: w('switchSerial'), firmware: w('switchFirmware'), source: 'snmp', ports: [port(3, 'stranger'), port(4, 'hidden')] },
    { hostKey: 'hiddenKey', name: w('hiddenSwitch'), maker: '', model: '', serial: '', firmware: '', source: 'snmp', ports: [] },
  ],
  links: ['stranger', 'hidden'].map((who, i) => ({ switchKey: 'recordedKey', portIndex: 3 + i, hostKey: `${who}Key`, farPort: w(`${who}FarPort`), confidence: 'certain', because: w(`${who}LinkBecause`) })),
  lastScan: {
    ...scan, stages: [{ id: 'sweep', state: 'done', progress: 1, note: w('stageNote') }], advice: [{ id: 'a1', tone: 'tip', title: w('adviceTitle'), text: w('adviceText') }],
    vantage: { machine: w('scanMachine'), networks: [{ adapter: w('scanAdapter'), ip: w('10.20.0.250'), cidr: w('10.20.0.0/24'), gateway: w('10.20.0.254') }], targets: [w('10.20.0.0/25')] },
  },
  hidden: ['hiddenKey'], dismissed: [w('dismissedId')], watch: { on: true, every: 15, request: { targets: [w('10.20.0.0/26')], speed: 'normal', services: true, credentialIds: [w('loginId')] } },
});

const ALWAYS = [
  'typeMaker', 'typeModel', 'siteName', 'siteCode', 'roomName', 'rackName', 'deviceName', 'portLabel', 'farDeviceName', 'deviceSpot', 'cableLabel', 'farEndPlace', 'farEndInternet',
  'strangerPortName',
];
const WITH_DETAILS = [
  'siteAddress', '10.20.0.1', '00:00:5e:00:53:01', 'deviceHostname', 'portVlan', '10.20.0.2', 'photoCaption', 'photoId',
  'recordedName', 'recordedOtherName', 'recordedMaker', 'recordedModel', 'strangerName', 'strangerOtherName', 'strangerMaker', 'strangerModel', '00:00:5e:00:53:03', '10.20.0.3',
  'switchName', 'switchMaker', 'switchModel', 'strangerPortAlias', 'strangerPortVlan', 'strangerNeighbourPort', 'strangerFarPort',
];
/** Values such as '10.20.0.2' are also the start of '10.20.0.254', so each has to stand alone. */
const shows = (details: boolean): string[] => {
  const text = JSON.stringify(trimForSharing(site, live, details));
  return [...words].filter((x) => text.includes(`"${x}"`));
};

describe('what someone with only the code can see', () => {
  it('is names, places, ports and cables', () => {
    expect(shows(false).sort()).toEqual([...ALWAYS].sort());
  });
  it('adds addresses, photos and unrecorded devices when details are on, but never anything internal', () => {
    expect(shows(true).sort()).toEqual([...ALWAYS, ...WITH_DETAILS].sort());
  });
  it.each([true, false])('is still a proper site (details %s)', (details) => {
    const { site: s, live: l } = trimForSharing(site, live, details);
    expect(Site.parse(s)).toEqual(s);
    expect(SiteLive.parse(l)).toEqual(l);
    expect(s.devices[0]).toMatchObject({ status: 'flagged', kind: 'switch', ports: { 'lan-1': { off: true, note: '' } } });
    expect(s.cables[0]).toMatchObject({ color: '#c93a2f', a: site.cables[0].a, b: site.cables[0].b });
    expect(l).toMatchObject({ siteId: 's1', hidden: [], dismissed: [], watch: { on: false, request: null } });
  });
  it('lists only recorded devices when details are off, and never hidden ones', () => {
    expect(trimForSharing(site, live, false).live.hosts.map((h) => h.key)).toEqual(['d1']);
    expect(trimForSharing(site, live, true).live.hosts.map((h) => h.key)).toEqual(['d1', expect.stringMatching(/^h[\da-f]{10}$/)]);
    expect(trimForSharing(site, live, true).live.links).toHaveLength(1);
  });
  it('calls a device nobody has written down the same thing every time, so a link to it never opens another one', () => {
    const keyOf = (s: Site, hosts: Host[], ip: string): string | undefined => trimForSharing(s, { ...live, hosts }, true).live.hosts.find((h) => h.ips.includes(ip))?.key;
    const others = [host(5, 'fifth'), host(6, 'sixth')];
    const before = keyOf(site, [...live.hosts, ...others], '10.20.0.6')!;
    expect(keyOf(site, [others[1], ...live.hosts], '10.20.0.6')).toBe(before);
    expect(keyOf(site, [...live.hosts, ...others], '10.20.0.5')).not.toBe(before);
    // Somebody may have given a device in the record that very id.
    const taken: Site = { ...site, devices: [...site.devices, makeDevice({ id: before, name: 'Odd one', templateId: 't1', kind: 'switch', place: { type: 'room', roomId: 'r1', spot: '' } })] };
    expect(keyOf(taken, [...live.hosts, ...others], '10.20.0.6')).toMatch(/^h[\da-f]{10}$/);
    expect(keyOf(taken, [...live.hosts, ...others], '10.20.0.6')).not.toBe(before);
  });
  it('says whether something is answering when it was hidden first and written down later, but nothing else the network said about it', () => {
    const later: Site = { ...site, devices: [...site.devices, makeDevice({ id: 'd4', name: 'Pump controller', templateId: 't1', kind: 'controller', place: { type: 'room', roomId: 'r1', spot: '' }, mac: '00:00:5e:00:53:04' })] };
    for (const details of [true, false]) {
      const t = trimForSharing(later, live, details);
      expect(deviceLive(t.site, t.live, 'd4').state).toBe('up');
      expect(t.live.hosts.find((h) => h.key === 'd4')).toMatchObject({ name: 'Pump controller', mac: '', ips: [], names: [], maker: '', model: '' });
      const text = JSON.stringify(t.live);
      expect([...words].filter((x) => /^hidden|\.4$|:04$/.test(x) && text.includes(`"${x}"`))).toEqual([]);
      expect(t.live.links.map((l) => l.hostKey)).not.toContain('d4');
    }
  });
  it('says when each switch was last asked, because its lights are as old as that', () => {
    const readAt = '2026-12-01T00:00:00.000Z';
    expect(trimForSharing(site, { ...live, switches: live.switches.map((v) => ({ ...v, readAt })) }, false).live.switches.map((v) => v.readAt)).toEqual([readAt]);
  });
  it('leaves out anything added later, until somebody decides about it', () => {
    const each = (x: object, change: (v: unknown, k: string) => unknown): object => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, change(v, k)]));
    /** Puts something new in every part of it, apart from the sockets on a type of equipment and what a photo is of. */
    const grown = (x: unknown): unknown => {
      if (Array.isArray(x)) return x.map(grown);
      if (!x || typeof x !== 'object') return x;
      const isById = (v: unknown, k: string): v is object => k === 'templates' || (k === 'ports' && !Array.isArray(v));
      return { ...each(x, (v, k) => (['groups', 'on'].includes(k) ? v : isById(v, k) ? each(v, grown) : grown(v))), later: 'addedLater' };
    };
    const [s, l] = [grown(site) as Site, grown({ ...live, hidden: [] }) as SiteLive];
    expect(JSON.stringify([s, l]).match(/addedLater/g)!.length).toBeGreaterThan(40);
    for (const details of [true, false]) expect(JSON.stringify(trimForSharing(s, l, details))).not.toContain('addedLater');
  });
});

describe('something somebody has hidden', () => {
  const KEY = '00-00-5e-00-53-04';
  const camera = aHost(4, { key: KEY, name: 'safe-room-cam.shop.example', names: [{ source: 'dns', name: 'safe-room-cam.shop.example' }], kind: 'camera' });
  const socket = (n: number, p: Partial<SwitchPort> = {}): SwitchPort => ({ ...port(n, 'x'), name: `Gi1/0/${n}`, alias: `Desk ${n}`, vlan: 'Office (10)', macs: [], neighbour: null, ...p });
  const heard = (p: Partial<Neighbour>): Neighbour => ({ source: 'cdp', name: '', port: 'eth0', mac: '', ip: '', about: '', ...p });
  /** A switch in the record with the camera on port 4 and a phone on port 3. */
  const start = (): { s: Site; l: SiteLive } => structuredClone({
    s: { ...site, devices: site.devices.map((d) => ({ ...d, ip: '', mac: d.id === 'd1' ? '00:00:5e:00:53:01' : '' })) },
    l: {
      ...emptyLive('s1'), hidden: [KEY], hosts: [aHost(1, { kind: 'switch' }), aHost(3, { name: 'desk-phone-3', kind: 'phone' }), camera],
      switches: [{ hostKey: aHost(1).key, name: 'core', maker: '', model: '', serial: '', firmware: '', source: 'snmp' as const, ports: [3, 4, 5].map((n) => socket(n, n < 5 ? { macs: [aHost(n).mac] } : {})) }],
      links: [3, 4].map((n) => ({ switchKey: aHost(1).key, portIndex: n, hostKey: n === 4 ? KEY : aHost(3).key, farPort: 'eth0', confidence: 'certain' as const, because: '' })),
    },
  });
  const GIVEN_AWAY = /safe\W*room\W*cam|10\.20\.0\.4\b|53[:-]04|192\.0\.2\.4/i;
  const at = (l: SiteLive, n: number): SwitchPort => l.switches[0].ports.find((p) => p.index === n)!;

  it.each<[where: string, put: (s: Site, l: SiteLive) => void]>([
    ['what the switch hears it call itself', (_, l) => { at(l, 4).neighbour = heard({ name: 'Safe-Room-Cam', ip: '192.0.2.4' }); }],
    ['what another port hears it call itself', (_, l) => { at(l, 5).neighbour = heard({ name: 'SAFE-ROOM-CAM.other.example' }); }],
    ['what another port hears from its address', (_, l) => { at(l, 5).neighbour = heard({ name: 'Axis', ip: '10.20.0.4' }); }],
    ['what is typed on the switch for its port', (_, l) => { at(l, 4).alias = 'The camera in the safe room'; at(l, 4).vlan = 'Cameras (30)'; at(l, 4).name = 'cam4'; }],
    ['what is typed on the switch for its port when no link was worked out', (_, l) => { l.links = []; Object.assign(at(l, 4), { alias: 'The camera in the safe room', vlan: 'Cameras (30)', name: 'cam4' }); }],
    ['what is typed on the switch for another port', (_, l) => { at(l, 5).alias = 'Old spot of Safe Room Camera'; }],
    ['its address typed on the switch', (_, l) => { at(l, 5).alias = 'Was 10.20.0.4'; at(l, 3).alias = 'not 0000.5e00.5304'; }],
    ['the name of another port', (_, l) => { at(l, 5).name = 'ether5-saferoomcam'; }],
    ['the name of a network', (_, l) => { at(l, 5).vlan = 'safe room cam only (31)'; }],
    ['the addresses learned on a shared port', (_, l) => { at(l, 5).macs = [aHost(3).mac, camera.mac]; }],
    ['the addresses learned, when it was last seen so long ago that only its key is left', (_, l) => { l.hosts = l.hosts.filter((h) => h.key !== KEY); at(l, 5).macs = [aHost(3).mac, camera.mac]; }],
    ['another device’s name for its own port', (_, l) => { at(l, 3).neighbour = heard({ name: 'desk-phone-3', port: 'To Safe-Room-Cam' }); l.links[0].farPort = 'To Safe-Room-Cam'; }],
    ['a second name of another device', (_, l) => { l.hosts[1].names = [{ source: 'mdns', name: 'Safe Room Cam' }]; }],
    ['the name of another device', (_, l) => { l.hosts[1].name = 'SAFE-ROOM-CAM'; l.switches[0].name = 'safe-room-cam'; }],
    ['the access point another device is on', (_, l) => { l.hosts[1].wifiVia = KEY; }],
    ['the label of a port', (s) => { s.devices[0].ports['lan-1'].label = 'Safe room cam'; s.devices[0].ports['lan-1'].vlan = 'Safe room cam'; }],
    ['the label of a cable', (s) => { s.cables[0].label = 'SAFE-ROOM-CAM 1'; }],
    ['the far end of a cable', (s) => { s.cables[1].b = placeEnd('The safe room camera'); s.cables[2].b = internetEnd('Safe room cam uplink'); }],
    ['where something is', (s) => { s.devices[1].place = { type: 'room', roomId: 'r1', spot: 'Under Safe-Room-Cam' }; }],
    ['what is written with a photo', (s) => { s.photos[0].caption = 'Safe room cam, front'; }],
  ])('isn’t mentioned in %s', (_, put) => {
    const { s, l } = start();
    put(s, l);
    for (const details of [true, false]) {
      const t = trimForSharing(s, l, details);
      expect(JSON.stringify(t)).not.toMatch(GIVEN_AWAY);
      expect(JSON.stringify(at(t.live, 4))).not.toMatch(/cam/i);
      expect(t.live.links.map((k) => k.portIndex)).not.toContain(4);
      expect([Site.parse(t.site), SiteLive.parse(t.live)]).toEqual([t.site, t.live]);
    }
  });
  it.each(['Gi1/0/4', 'GigabitEthernet2/0/4', 'ge-0/0/4', '4', 'A4', 'Port 4', 'ether4', 'sfp-sfpplus4', 'wan4', 'dmz', 'mgmt0', 'Slot: 0 Port: 4 Gigabit - Level', '10GE1/0/4'])('doesn’t cost its port the name a switch gives it, such as %s', (name) => {
    const { s, l } = start();
    at(l, 4).name = name;
    expect(at(trimForSharing(s, l, false).live, 4)).toMatchObject({ name, up: true, speed: 1000, watts: 4 });
  });
  it('leaves everything else as it is', () => {
    const { s, l } = start();
    s.devices[0].ports['lan-1'].label = 'Camera, safe';
    const t = trimForSharing(s, l, true);
    expect(t.site.devices[0].ports['lan-1'].label).toBe('Camera, safe');
    expect([3, 5].map((n) => at(t.live, n))).toMatchObject([{ alias: 'Desk 3', vlan: 'Office (10)', macs: [aHost(3).mac] }, { alias: 'Desk 5', vlan: 'Office (10)' }]);
    expect(t.live.hosts.map((h) => h.name)).toEqual(['thing-1', 'desk-phone-3']);
  });
  it.each<[name: string, mentioned: string[], not: string[]]>([
    ['bar', ['The bar', 'BAR 2', 'behind-bar'], ['Barrel room', 'Minibar']],
    ['till-1', ['Till 1', 'TILL1.', 'till-1.shop.example'], ['Till 12', 'Till 2', 'Still 1']],
    ['Zoë’s iPhone', ['Zoes iPhone', 'zoe-s-iphone'], ['iPhone', 'Zoo']],
    ['camera', [], ['Camera 3', 'camera']], // half of all cameras call themselves that
  ])('is found by the name %s in what people type, but not in other words', (name, mentioned, not) => {
    const { s, l } = start();
    Object.assign(l.hosts[2], { name, names: [] });
    const label = (text: string): string => { s.cables[0].label = text; return trimForSharing({ ...s }, l, false).site.cables[0].label; };
    expect(mentioned.map(label)).toEqual(mentioned.map(() => ''));
    expect(not.map(label)).toEqual(not);
  });
  it('gives nothing away by a name that is on the page anyway', () => {
    const { s, l } = start();
    s.rooms[0].name = 'Safe room cam';
    s.cables[0].label = 'To safe room cam';
    expect(trimForSharing(s, l, false).site.cables[0].label).toBe('To safe room cam');
    // The same thing found twice, on two of its addresses. Somebody hid the one they didn't need.
    const twice = start();
    twice.l.hosts[0].name = 'safe-room-cam';
    at(twice.l, 5).neighbour = heard({ name: 'Safe-Room-Cam', mac: aHost(1).mac });
    expect(at(trimForSharing(twice.s, twice.l, true).live, 5)).toMatchObject({ alias: 'Desk 5', neighbour: { name: 'Safe-Room-Cam', mac: aHost(1).mac } });
  });
});

describe('an address that is part of a name', () => {
  /** What a visitor is told when the switch in the record has this name. Its addresses are 10.20.0.1 and 00:00:5e:00:53:01. */
  const called = (name: string, details = false): string => trimForSharing({ ...site, devices: [{ ...site.devices[0], name }, site.devices[1]] }, live, details).site.devices[0].name;

  it.each([
    ['Battery backup at 10.20.0.30', 'Battery backup'], // what Farend itself calls something without a name
    ['Dell laptop at 00:00:5e:00:53:44', 'Dell laptop'], ['NAS 0000.5e00.5304', 'NAS'], ['NAS at 2001:db8::5', 'NAS'], ['Gate at fe80::1%eth0', 'Gate'],
    ['Dock camera (IP: 10.20.0.41), north', 'Dock camera north'], ['Dock camera - 10.20.0.41', 'Dock camera'], ['10.20.0.41 dock camera', 'dock camera'], ['Tills 10.20.0.8, 10.20.0.9', 'Tills'],
    ['Office http://10.20.0.41:8080/login', 'Office'], ['Range 10.20.0.0/24', 'Range'], ['Shop 203.0.113.9.', 'Shop'],
    ['ip-10-20-0-1', 'Switch'], ['BRW00005E005301', 'Switch'], ['10.20.0.41', 'Switch'], // nothing is left of it, so it goes by what it is
  ])('is left out: %s', (name, told) => {
    expect(called(name)).toBe(told);
    expect(called(name, true)).toBe(name);
  });
  it.each(['Till 3', 'Rack 2.1.4', 'Jack 02-03-15-07', 'Backup of 12:30:45', 'Gi1/0/17', 'Pump 123456789012', 'Face::plate', 'Not at 7'])('isn’t seen where there is none: %s', (name) => expect(called(name)).toBe(name));
  it('is left out of rooms, racks, places and what a switch calls its ports, but a label says what is on the thing itself', () => {
    const at = ' at 10.20.0.41';
    const { site: s, live: l } = structuredClone({ site, live });
    [s.name, s.rooms[0].name, s.racks[0].name] = [`Shop${at}`, `Loft${at}`, '10.20.0.41'];
    s.devices[1].place = { type: 'room', roomId: 'r1', spot: `By the camera${at}` };
    s.devices[0].ports['lan-1'].label = 'cam 10.20.0.41';
    Object.assign(s.cables[0], { label: 'cam 10.20.0.41' });
    s.cables[1].b = placeEnd('10.20.0.41');
    l.switches[0].ports[0].name = `ether3${at}`;
    const t = trimForSharing(s, l, false);
    expect([t.site.name, t.site.rooms[0].name, t.site.racks[0].name]).toEqual(['Shop', 'Loft', 'Rack']);
    expect(t.site.devices[1].place).toMatchObject({ spot: 'By the camera' });
    expect(t.site.cables[1].b).toEqual(placeEnd('Somewhere else'));
    expect(t.live.switches[0].ports[0].name).toBe('ether3');
    expect([t.site.cables[0].label, t.site.devices[0].ports['lan-1'].label]).toEqual(['cam 10.20.0.41', 'cam 10.20.0.41']);
    expect(Site.parse(t.site)).toEqual(t.site);
  });
  it('can leave two devices with one name, and each still has its own light', () => {
    const cameras = [5, 6].map((n) => makeDevice({ id: `cam${n}`, name: `Camera at 10.20.0.${n}`, templateId: 't1', kind: 'camera', ip: `10.20.0.${n}`, place: { type: 'room', roomId: 'r1', spot: '' } }));
    const seen = { ...live, hidden: [], hosts: [aHost(5, { name: '', names: [], online: false }), aHost(6, { name: '', names: [], online: true })] };
    const t = trimForSharing({ ...site, devices: [...site.devices, ...cameras] }, seen, false);
    expect(t.site.devices.slice(2).map((d) => d.name)).toEqual(['Camera', 'Camera']);
    expect(['cam5', 'cam6'].map((id) => deviceLive(t.site, t.live, id).state)).toEqual(['quiet', 'up']);
    expect(JSON.stringify(t)).not.toMatch(/10\.20\.0\.[56]\b/);
  });
});

describe('lights on the shared page', () => {
  const demo = demoSite();
  const seen: SiteLive = { ...emptyLive(demo.id), hosts: demo.devices.filter((d) => d.ip || d.mac).map((d, i) => ({ ...aHost(1), key: `x${i}`, mac: d.mac, ips: d.ip ? [d.ip] : [], name: `net-${i}`, online: i % 3 > 0 })) };
  const lights = (s: Site, l: SiteLive): Map<string, boolean> => new Map([...matchHosts(s, l).host].map(([id, h]) => [id, h.online]));

  it('match the real ones when details are on', () => {
    const t = trimForSharing(demo, seen, true);
    expect(lights(demo, seen).size).toBeGreaterThan(10);
    expect(lights(t.site, t.live)).toEqual(lights(demo, seen));
  });
  it('never show the wrong state when details are off', () => {
    const t = trimForSharing(demo, seen, false);
    const [real, shown] = [lights(demo, seen), lights(t.site, t.live)];
    expect(shown.size).toBeGreaterThan(real.size / 2);
    for (const [id, online] of shown) expect([id, online]).toEqual([id, real.get(id)]);
  });

  /** Every port's light, by device and port. */
  const ports = (s: Site, l: SiteLive): Map<string, { light: string; words: string }> =>
    new Map(s.devices.flatMap((d) => [...portsOf(templateOf(s, d)).keys()].map((id) => [`${d.name} ${id}`, portLight(s, l, d.id, id)] as const)));
  const colours = (of: Map<string, { light: string }>): string[] => [...of].map(([id, { light }]) => `${id} ${light}`);
  const now = demoLive('2026-12-23T00:00:00.000Z');
  it.each([true, false])('are the same colour as for someone who has signed in (details %s)', (details) => {
    const t = trimForSharing(demo, now, details);
    expect(new Set(colours(ports(demo, now)).map((x) => x.split(' ').at(-1)))).toEqual(new Set(['good', 'slow', 'bad', 'off'])); // so there is something to compare
    expect(colours(ports(t.site, t.live))).toEqual(colours(ports(demo, now)));
  });
  it.each([true, false])('are the same colour when what is on some ports has been hidden (details %s)', (details) => {
    const hidden = now.hosts.filter((h) => !matchHosts(demo, now).device.has(h.key)).map((h) => h.key);
    expect(hidden.length).toBeGreaterThan(1);
    const some = { ...now, hidden };
    const t = trimForSharing(demo, some, details);
    expect(colours(ports(t.site, t.live))).toEqual(colours(ports(demo, some)));
  });
  it('are never wrong when something was hidden and written down later', () => {
    const all = { ...now, hidden: now.hosts.map((h) => h.key) };
    const [real, shown] = [ports(demo, all), ports(...(({ site: s, live: l }) => [s, l] as const)(trimForSharing(demo, all, true)))];
    for (const [id, { light }] of shown) if (light !== 'off') expect([id, light]).toEqual([id, real.get(id)!.light]);
    expect([...shown.values()].filter((x) => x.light !== 'off').length).toBeGreaterThan([...real.values()].filter((x) => x.light !== 'off').length * 0.9);
  });
  it('leave the speed out where it would look slow only because the page isn’t told what is there', () => {
    const [on, off] = [true, false].map((details) => { const t = trimForSharing(demo, now, details); return ports(t.site, t.live); });
    expect(on.get('Packaging switch lan-9')?.words).toBe('Linked at 100 Mb, giving 2.4 W'); // a sensor nobody has written down, and that is all it can do
    expect(off.get('Packaging switch lan-9')).toEqual({ light: 'good', words: 'Linked, giving 2.4 W' });
    expect([...off.values()].filter((x) => x.light === 'slow')).toEqual([...on.values()].filter((x) => x.light === 'slow')); // a real one still says so
  });
});
