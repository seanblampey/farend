// Fills every private corner of a site with a word of its own, then checks exactly which ones come out the other side.
import { describe, expect, it } from 'vitest';
import { demoLive } from '../shared/demo/live.ts';
import { demoSite } from '../shared/demo/site.ts';
import { portLight } from '../shared/light.ts';
import { deviceLive, matchHosts } from '../shared/live.ts';
import { portsOf, templateOf } from '../shared/lookup.ts';
import { emptyLive, internetEnd, makeCable, makeDevice, makeGroup, makePhoto, makeRack, makeSite, makeTemplate, placeEnd, portEnd } from '../shared/make.ts';
import { Site, SiteLive, type Host, type SwitchPort } from '../shared/schema.ts';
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
  'switchMaker', 'switchModel', 'strangerPortName', 'hiddenPortName', // what the switch calls its sockets, such as 'Port 4'
];
const WITH_DETAILS = [
  'siteAddress', '10.20.0.1', '00:00:5e:00:53:01', 'deviceHostname', 'portVlan', '10.20.0.2', 'photoCaption', 'photoId',
  'recordedName', 'recordedOtherName', 'recordedMaker', 'recordedModel', 'strangerName', 'strangerOtherName', 'strangerMaker', 'strangerModel', '00:00:5e:00:53:03', '10.20.0.3',
  'switchName', 'strangerPortAlias', 'hiddenPortAlias', 'strangerPortVlan', 'hiddenPortVlan', 'strangerNeighbourPort', 'strangerNeighbourAbout', 'strangerFarPort',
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
    expect(trimForSharing(site, live, true).live.hosts.map((h) => h.key)).toEqual(['d1', 'h1']);
    expect(trimForSharing(site, live, true).live.links).toHaveLength(1);
  });
  it('says whether something is answering when it was hidden first and written down later, but nothing else the network said about it', () => {
    const later: Site = { ...site, devices: [...site.devices, makeDevice({ id: 'd4', name: 'Pump controller', templateId: 't1', kind: 'controller', place: { type: 'room', roomId: 'r1', spot: '' }, mac: '00:00:5e:00:53:04' })] };
    for (const details of [true, false]) {
      const t = trimForSharing(later, live, details);
      expect(deviceLive(t.site, t.live, 'd4').state).toBe('up');
      expect(t.live.hosts.find((h) => h.key === 'd4')).toMatchObject({ name: 'Pump controller', mac: '', ips: [], names: [], maker: '', model: '' });
      const text = JSON.stringify(t.live);
      expect([...words].filter((x) => /^hidden|\.4$|:04$/.test(x) && text.includes(`"${x}"`))).toEqual(['hiddenPortName', ...(details ? ['hiddenPortAlias', 'hiddenPortVlan'] : [])]); // what the switch calls the socket it is in
    }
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
  it('leave the speed out where it would look slow only because the page isn’t told what is there', () => {
    const [on, off] = [true, false].map((details) => { const t = trimForSharing(demo, now, details); return ports(t.site, t.live); });
    expect(on.get('Packaging switch lan-9')?.words).toBe('Linked at 100 Mb, giving 2.4 W'); // a sensor nobody has written down, and that is all it can do
    expect(off.get('Packaging switch lan-9')).toEqual({ light: 'good', words: 'Linked, giving 2.4 W' });
    expect([...off.values()].filter((x) => x.light === 'slow')).toEqual([...on.values()].filter((x) => x.light === 'slow')); // a real one still says so
  });
});
