import { describe, expect, it } from 'vitest';
import { demoSite } from './demo/site.ts';
import { describeEnd } from './lookup.ts';
import { emptyLive, makeCable, makeDevice, makeRack, makeRoom, makeSite, placeEnd, portEnd } from './make.ts';
import { applyOps } from './ops.ts';
import type { Starter } from './routes.ts';
import { SearchHit, Site as SiteShape, type Host, type Op, type Site, type SiteLive } from './schema.ts';
import { searchSite, searchSites } from './search.ts';
import { STARTERS, rebuildSite, starterSite } from './starters.ts';
import { networkMap, pathToInternet } from './trace.ts';

const site = demoSite();

/* ------------------------------------------------------------------ finding things */

const say = (h: SearchHit): string => `${h.type} ${h.id}${h.portId && `.${h.portId}`}`;
const find = (q: string, live: SiteLive | null = null, max = 20): string[] => searchSite(site, live, q, max).map(say);
const first = (q: string, s: Site = site): SearchHit => searchSite(s, null, q)[0];

const host = (p: Partial<Host> & { key: string }): Host => ({
  mac: '', ips: [], name: '', names: [], maker: '', model: '', system: '', kind: 'other', confidence: 0.5, because: [], services: [], link: '',
  online: true, rtt: 1, privateMac: false, wifiVia: '', firstSeen: '2026-12-01T01:00:00.000Z', lastSeen: '2026-12-01T01:00:00.000Z', ...p,
});

describe('finding things', () => {
  it('finds devices by a name that is only half remembered', () => {
    expect(find('till').slice(0, 3)).toEqual(['device till-1', 'device till-2', 'device till-3']);
    expect(find('till 2')[0]).toBe('device till-2');
    expect(find('taproom ap')[0]).toBe('device ap-taproom');
    expect(find('cold cam')[0]).toBe('device cam-cold');
    expect(find('camera cold')[0]).toBe('device cam-cold');
    expect(find('managers phone')[0]).toBe('device phone-manager');
    expect(find('front desk pc')[0]).toBe('device pc-front');
    expect(find('the camera in the cold store')[0]).toBe('device cam-cold');
    expect(find('ups')[0]).toBe('device ups');
    expect(find('ups').slice(0, 5)).toContain('device pack-ups');
  });
  it('finds devices by any part of an address, however it is written', () => {
    expect(find('10.20.0.13')).toEqual(['device till-1', 'device till-2', 'device till-3']);
    expect(find('10.20.0.1')[0]).toBe('device firewall'); // the exact one comes before 10.20.0.10 and friends
    expect(find('.131')[0]).toBe('device till-1');
    expect(find('https://10.20.0.20/login')[0]).toBe('device recorder');
    for (const q of ['53:1c', '53-1C', '00-00-5E-00-53-1C', '0000.5e00.531c', '00005E00531C', '531c']) expect(find(q), q).toEqual(['device phone-front']);
  });
  it('goes by the address when there is one among other words', () => {
    for (const q of ['camera at 10.20.0.160', 'Camera 10.20.0.160?', 'is 00:00:5e:00:53:a2 a printer', 'printer (0000.5e00.53a2)']) {
      const live: SiteLive = { ...emptyLive(site.id), hosts: [host({ key: 'n2', mac: '00:00:5e:00:53:a2', ips: ['10.20.0.160'], kind: 'camera' })] };
      expect(find(q, live)[0], q).toBe('host n2');
    }
    expect(find('printer 10.20.0.13')[0]).toBe(find('10.20.0.13')[0]);
    // With nothing at that address, the other words still count.
    expect(find('office printer 192.0.2.99')[0]).toBe('device printer');
  });
  it('finds cables by label', () => {
    for (const q of ['A-17', 'a17', 'A 17']) {
      expect(first(q), q).toMatchObject({ type: 'cable', id: 'lead-core-17', title: 'A-17', detail: 'Core switch port 17 to Taproom access point' });
      // The lead and the wall cable carry the same label and make one run, so they are one answer.
      expect(find(q).filter((h) => h.startsWith('cable')), q).toEqual(['cable lead-core-17']);
    }
    expect(find('A-1')[0]).toBe('cable lead-core-1'); // printed as A-01
    expect(first('aerial')).toMatchObject({ id: 'lte-aerial', detail: '4G backup modem port Aerial to the internet: 4G backup' });
  });
  it('finds a port by its device and number', () => {
    for (const q of ['core 17', 'core switch port 17', 'port 17 core switch', 'core p17', 'sbc-core 17']) {
      expect(first(q), q).toMatchObject({ type: 'port', id: 'core', portId: 'lan-17', title: 'Core switch port 17', detail: 'To Taproom access point, through Patch panel A port 17' });
    }
    expect(find('core sfp 1')[0]).toBe('port core.sfp-1');
    expect(find('firewall wan 2')[0]).toBe('port firewall.wan-2');
    expect(find('firewall wan').slice(0, 2)).toEqual(['port firewall.wan-1', 'port firewall.wan-2']);
    expect(find('port wan 1 firewall')[0]).toBe('port firewall.wan-1');
    expect(first('panel a 17')).toMatchObject({ type: 'port', id: 'panel-a', portId: 'p-17', detail: 'Core switch port 17 to Taproom access point' });
    expect(first('core 30').detail).toBe('Nothing recorded here');
    expect(first('office switch 11').detail).toBe('Stops at Patch panel B port 11. Nothing is recorded past there');
    expect(find('port 17')).toEqual(['port core.lan-17', 'port office-switch.lan-17', 'port pack-switch.lan-17', 'port panel-a.p-17', 'port panel-b.p-17', 'port panel-c.p-17', 'cable lead-core-17']);
  });
  it('keeps the device number and the port number apart', () => {
    const at = (u: number) => ({ type: 'rack' as const, rackId: 'k', u, offset: 0, side: 'front' as const });
    const sw = (id: string, name: string, u: number) => makeDevice({ id, name, kind: 'switch', templateId: 'gen-switch-24', place: at(u) });
    const two: Site = { ...site, racks: [makeRack({ id: 'k', name: 'Rack' })], devices: [sw('s1', 'Switch 1', 1), sw('s2', 'Switch 2', 2)], cables: [], templates: { ...site.templates, 'gen-switch-24': site.templates['gen-switch-24-poe'] } };
    expect(searchSite(two, null, 'switch 2 port 1').map(say)).toEqual(['port s2.lan-1', 'port s2.sfp-1']);
    expect(first('switch 1', two)).toMatchObject({ type: 'device', id: 's1' });
  });
  it('finds what people wrote on ports, in notes, and in the other details', () => {
    expect(first('canning crew')).toMatchObject({ type: 'port', id: 'core', portId: 'lan-24', title: 'Core switch port 24' });
    expect(first('canning crew').detail).toBe('Nothing recorded here. Note: Kept free for the visiting canning crew.');
    expect(first('fermentation')).toMatchObject({ id: 'tank-control' });
    expect(first('fermentation').detail).toMatch(/^Brewhouse, Grey box beside tank 6\. Note: .*fermentation/);
    expect(first('SAMPLE-CORE-01')).toMatchObject({ id: 'core', detail: 'Main rack, unit 22. Serial number SAMPLE-CORE-01' });
    expect(first('sbc-nas')).toMatchObject({ id: 'storage', detail: 'Main rack, unit 11. Hostname sbc-nas' });
    const changed = applyOps(site, [
      { op: 'device.update', id: 'printer', patch: { asset: 'SB 0042' } },
      { op: 'port.update', deviceId: 'core', portId: 'lan-30', patch: { label: 'Stage box', vlan: 'Guests 40' } },
    ]).site;
    expect(first('sb0042', changed)).toMatchObject({ id: 'printer', detail: 'Office, by the kitchenette. Asset tag SB 0042' });
    expect(first('stage box', changed)).toMatchObject({ type: 'port', portId: 'lan-30', title: 'Core switch port 30', detail: 'Labelled Stage box. Nothing recorded here' });
    expect(first('vlan 40', changed)).toMatchObject({ type: 'port', portId: 'lan-30' });
  });
  it('finds racks, rooms, spots and the site itself', () => {
    expect(first('main rack')).toMatchObject({ type: 'rack', id: 'rack-main', title: 'Main rack', detail: 'Comms cupboard, floor rack, 24 units' });
    expect(first('comms cupboard')).toMatchObject({ type: 'rack', id: 'rack-main' });
    expect(find('taproom')).toEqual(expect.arrayContaining(['device till-1', 'device menu-screen', 'device music']));
    expect(find('light pole')[0]).toBe('device cam-carpark');
    expect(first('saltbush')).toMatchObject({ type: 'site', id: 'sample-brewery', title: 'Saltbush Brewing', detail: 'Quandong Road (a made-up place)' });
    expect(first('SBC')).toMatchObject({ type: 'site' });
  });
  it('puts exact and leading matches first, then whole words, then loose ones', () => {
    const fibre = find('fibre');
    expect(fibre[0]).toBe('device nbn'); // starts with it
    expect(fibre[1]).toBe('cable uplink-pack'); // FIBRE 1
    expect(fibre[2]).toBe('cable nbn-street'); // STREET FIBRE
    expect(find('fiber')).toEqual(fibre);
    const taproom = find('taproom', null, 50);
    const at = (id: string) => taproom.indexOf(id);
    expect(at('device ap-taproom')).toBeLessThan(at('device till-1')); // in the name before in the room
    expect(at('device till-1')).toBeLessThan(at('device server')); // in the room before in a note
    expect(at('device server')).toBeGreaterThan(-1);
  });
  it('forgives a slip of the finger, but only when nothing matches as typed', () => {
    expect(find('taprom ap')[0]).toBe('device ap-taproom');
    expect(find('acounts')[0]).toBe('device pc-accounts');
    expect(find('brewhuose camera')[0]).toBe('device cam-brewhouse');
    expect(find('zzzz')).toEqual([]);
  });
  it('settles for part of the question when nothing answers all of it', () => {
    expect(find('what is on port 17 of the core switch')[0]).toBe('port core.lan-17');
    expect(find('camera near the kiosk')[0]).toMatch(/^device cam-/);
    expect(find('core 99')[0]).toBe('device core');
    expect(find('unit 22')[0]).toBe('device core');
    // An address that isn't there is an answer in itself. Don't offer something else.
    expect([find('10.20.0.99'), find('00:00:5e:00:53:ff')]).toEqual([[], []]);
  });
  it('takes any question at all in its stride', () => {
    for (const q of ['constructor', '__proto__', 'toString valueOf', '(', '[]+*$^\\', '\u0000', '😀', ':', '...', '-', 'x'.repeat(5000)]) expect(find(q), q).toEqual([]);
    expect(find('core constructor')[0]).toBe('device core');
  });
  it('says nothing for an empty question, and stops at the number asked for', () => {
    expect([find(''), find('   '), find('--')]).toEqual([[], [], []]);
    expect(find('core', null, 3).length).toBe(3);
    expect(new Set(find('core', null, 100)).size).toBe(find('core', null, 100).length);
  });
  it('describes a run the same way round whichever end was written down first', () => {
    const turned = { ...site, cables: site.cables.map((c) => ({ ...c, a: c.b, b: c.a })) };
    expect(first('A-17', turned)).toMatchObject({ title: 'A-17', detail: 'Core switch port 17 to Taproom access point' });
    const more = applyOps(site, [
      { op: 'cable.add', cable: makeCable({ id: 'bar', a: portEnd('panel-a', 'p-20', 'back'), b: placeEnd('Wall jack behind the bar') }) },
      { op: 'cable.add', cable: makeCable({ id: 'bar-lead', a: portEnd('panel-a', 'p-20'), b: portEnd('core', 'lan-20') }) },
    ]).site;
    expect(first('wall jack', more)).toMatchObject({ type: 'cable', title: 'Core switch port 20 to Wall jack behind the bar', detail: 'Blue Cat 6 cable with no label' });
  });
  it('finds things on the network that nobody has written down', () => {
    const live: SiteLive = {
      ...emptyLive(site.id), hidden: ['ip-10-20-0-161'], hosts: [
        host({ key: 'n1', mac: '00:00:5e:00:53:a1', ips: ['fe80::a1', '10.20.0.150'], name: 'visitor-laptop.sbc.example', maker: 'Example Computers', kind: 'laptop' }),
        host({ key: 'n2', mac: '00:00:5e:00:53:a2', ips: ['10.20.0.160'], maker: 'Example Cameras', kind: 'camera', online: false }),
        host({ key: 'ip-10-20-0-161', ips: ['10.20.0.161'] }),
        host({ key: 'n4', mac: '00:00:5e:00:53:a4', ips: ['10.20.0.162'], maker: 'Example Audio', model: 'Loud 5', kind: 'speaker' }),
      ],
    };
    // Each has the name it has on every other page.
    const [laptop] = searchSite(site, live, 'visitor');
    expect(laptop).toMatchObject({ type: 'host', id: 'n1', title: 'visitor-laptop', detail: 'On the network but not in the record, 10.20.0.150, made by Example Computers' });
    expect(find('10.20.0.150', live)).toEqual(['host n1']);
    expect(find('fe80::a1', live)).toEqual(['host n1']);
    expect(find('53:a2', live)).toEqual(['host n2']);
    expect(searchSite(site, live, 'example cameras')[0]).toMatchObject({ title: 'Camera at 10.20.0.160', detail: 'Not in the record and gone quiet, made by Example Cameras' });
    expect(searchSite(site, live, 'loud')[0]).toMatchObject({ title: 'Example Audio Loud 5', detail: 'On the network but not in the record, 10.20.0.162' });
    // Hidden from the lists, but someone who types its address still deserves the answer.
    expect(searchSite(site, live, '10.20.0.161')[0]).toMatchObject({ title: 'Device at 10.20.0.161', detail: 'On the network but not in the record, hidden by someone' });
  });
  it('leads to the recorded device when the network knows it by another name or address', () => {
    const live: SiteLive = { ...emptyLive(site.id), hosts: [host({ key: 'p1', mac: '00:00:5e:00:53:1b', ips: ['10.20.0.177'], name: 'BRW0042', names: [{ source: 'mdns', name: 'BRW0042.local' }], kind: 'printer' })] };
    expect(searchSite(site, live, 'brw0042')[0]).toMatchObject({ type: 'device', id: 'printer', title: 'Office printer', detail: 'Office, by the kitchenette. Called BRW0042 on the network' });
    expect(searchSite(site, live, '10.20.0.177').map(say)).toEqual(['device printer']);
  });
  it('finds a recorded device by the maker and model the network knows', () => {
    const [known, partly] = [host({ key: 'p1', mac: '00:00:5e:00:53:1b', maker: 'Example Print', model: 'Jet 9' }), host({ key: 'p1', mac: '00:00:5e:00:53:1b', maker: 'Example Print' })];
    expect(searchSite(site, { ...emptyLive(site.id), hosts: [known] }, 'jet 9')[0]).toMatchObject({ type: 'device', id: 'printer', detail: 'Office, by the kitchenette. Seen on the network as Example Print Jet 9' });
    expect(searchSite(site, { ...emptyLive(site.id), hosts: [partly] }, 'example print')[0]).toMatchObject({ id: 'printer', detail: 'Office, by the kitchenette. Made by Example Print' });
  });
  it('lists what is flagged, and says why', () => {
    const camera = 'Car park, Light pole. Flagged: Drops out when it rains. Check the pole joint.';
    expect(searchSite(site, null, 'flagged').map((h) => [h.title, h.detail])).toEqual([
      ['Car park camera', camera], ['A-13', 'Core switch port 13 to Car park camera. Flagged: Joint in the light pole lets water in.'],
    ]);
    expect(searchSite(site, null, 'flagged rains')[0].detail).toBe(camera);
    const silent: Site = { ...site, devices: site.devices.map((d) => (d.id === 'printer' ? { ...d, status: 'flagged' as const } : d)) };
    expect(searchSite(silent, null, 'flagged printer')[0]).toMatchObject({ id: 'printer', detail: 'Office, by the kitchenette. Flagged' });
  });
  it('gives well-formed answers and merges several sites by how good the match is', () => {
    for (const q of ['till', 'core 17', 'A-17', 'fibre', 'main', '10.20', 'a', '1']) for (const h of searchSite(site, null, q, 200)) {
      expect(SearchHit.parse(h)).toEqual(h);
      expect(h.title && h.detail, `${q}: ${say(h)}`).toBeTruthy();
      expect(h.siteName).toBe('Saltbush Brewing');
    }
    const shop = applyOps(makeSite({ id: 'shop', name: 'Corner shop', rooms: [makeRoom('Counter', 'counter')] }), [
      { op: 'template.put', template: site.templates['gen-till'] },
      { op: 'device.add', device: makeDevice({ id: 'only-till', name: 'Till', kind: 'till', templateId: 'gen-till', place: { type: 'room', roomId: 'counter', spot: '' } }) },
    ]).site;
    const both = searchSites([{ site, live: null }, { site: shop, live: null }], 'till', 3);
    expect(both.map((h) => `${h.siteName}: ${h.title}`)).toEqual(['Corner shop: Till', 'Saltbush Brewing: Till 1', 'Saltbush Brewing: Till 2']);
  });
  it('copes with a record that has holes in it', () => {
    const odd: Site = { ...site, templates: {}, rooms: [], racks: [] };
    for (const q of ['core 17', 'A-17', 'till', 'main']) expect(() => searchSite(odd, null, q)).not.toThrow();
  });
  it('is quick on a big site', () => {
    const big = bigSite();
    expect([big.devices.length, big.cables.length]).toEqual([2000, 5000]);
    searchSite(big, null, 'warm up');
    for (const q of ['camera 17', 'switch 12 port 9', '198.51.100.2', '53:1c', 'l-0419', 'building 3 fibre', 'c', 'cmaera 170']) {
      let hits = 0, took = Infinity;
      for (let go = 0; go < 4 && took >= 50; go++) { // the quickest of a few goes: the computer may be busy with something else
        const from = performance.now();
        hits = searchSite(big, null, q).length;
        took = Math.min(took, performance.now() - from);
      }
      expect(took, `'${q}' took ${took.toFixed(1)} ms for ${hits} hits`).toBeLessThan(50);
    }
  });
});

const EXAMPLES = ['10.20.0', '192.0.2', '198.51.100', '203.0.113'];
/** 2,000 devices and 5,000 cables: 100 switches, 80 patch panels and what hangs off them. */
function bigSite(): Site {
  const rooms = Array.from({ length: 40 }, (_, i) => makeRoom(`Building ${i % 8} level ${i % 5}`, `r${i}`));
  const devices = [
    ...Array.from({ length: 100 }, (_, i) => makeDevice({ id: `sw${i}`, name: `Switch ${i}`, kind: 'switch', templateId: 'gen-switch-48-poe', place: { type: 'room', roomId: `r${i % 40}`, spot: '' }, ip: `10.20.0.${i}` })),
    ...Array.from({ length: 80 }, (_, i) => makeDevice({ id: `pp${i}`, name: `Patch panel ${i}`, kind: 'patch-panel', templateId: 'gen-panel-24', place: { type: 'room', roomId: `r${i % 40}`, spot: '' } })),
    ...Array.from({ length: 1820 }, (_, i) => makeDevice({ id: `cam${i}`, name: `Camera ${i}`, kind: 'camera', templateId: 'gen-camera', place: { type: 'room', roomId: `r${i % 40}`, spot: `Pole ${i}` }, ip: `${EXAMPLES[(i >> 8) % 4]}.${i & 255}`, mac: `00:00:5e:00:53:${(i & 255).toString(16).padStart(2, '0')}`, notes: 'Cleaned every spring by the contractor.' })),
  ];
  const cables = [];
  for (let i = 0; i < 1820; i++) {
    const jack = { d: `pp${Math.floor(i / 24)}`, p: `p-${(i % 24) + 1}` };
    cables.push(makeCable({ id: `lead${i}`, a: portEnd(`sw${Math.floor(i / 48)}`, `lan-${(i % 48) + 1}`), b: portEnd(jack.d, jack.p), label: `L-${String(i).padStart(4, '0')}` }));
    cables.push(makeCable({ id: `run${i}`, a: portEnd(jack.d, jack.p, 'back'), b: portEnd(`cam${i}`, 'lan-1'), label: `L-${String(i).padStart(4, '0')}` }));
  }
  for (let i = 0; cables.length < 5000; i++) cables.push(makeCable({ id: `spare${i}`, a: portEnd(`sw${40 + Math.floor(i / 48)}`, `lan-${(i % 48) + 1}`), b: placeEnd(`Wall jack ${i}`), kind: 'fiber-multi' }));
  return { ...site, id: 'big', rooms, racks: [], devices, cables, photos: [] };
}

/* ------------------------------------------------------------------ ready-made sites */

/** Every cable as 'device port to device port'. */
const wired = (s: Site): string[] => s.cables.map((c) => [c.a, c.b].map((e) => `${describeEnd(s, e)}${e.type === 'port' && e.side === 'back' ? ' back' : ''}`).join(' to ')).sort();
const named = (s: Site, name: string) => s.devices.find((d) => d.name === name)!;

describe('ready-made sites', () => {
  const about = { name: 'My place', code: 'MP', address: '1 Example Street' };
  const make = (starter: Starter) => starterSite(starter, about);
  const idsIn = (s: Site) => [s.id, ...[s.rooms, s.racks, s.devices, s.cables, s.photos].flat().map((x) => x.id)];
  const names = (s: Site) => s.devices.map((d) => d.name);
  /** The names of the gear between a device and the internet, starting with the device itself. */
  const wayOut = (s: Site, name: string) => pathToInternet(s, named(s, name).id).stops.map((x) => s.devices.find((d) => d.id === x.deviceId)?.name);
  /** Everything that uses the network. Panels, tidies, shelves and power strips don't. */
  const online = (s: Site) => s.devices.filter((d) => !['patch-panel', 'cable-manager', 'shelf', 'blank', 'pdu'].includes(d.kind) && d.name !== 'Packaging battery backup');

  it.each(STARTERS.map((s) => s.id))('%s is a complete record with ids of its own', (starter) => {
    const [one, two] = [make(starter), make(starter)];
    for (const s of [one, two]) {
      expect(SiteShape.parse(s)).toEqual(s);
      expect(s).toMatchObject(about);
      expect(new Set(idsIn(s)).size).toBe(idsIn(s).length);
    }
    const others = new Set([...idsIn(two), ...idsIn(site)]);
    expect(idsIn(one).filter((id) => others.has(id))).toEqual([]);
  });
  it.each(STARTERS.map((s) => s.id))('%s could have been built by hand, one step at a time', (starter) => {
    const s = make(starter);
    const steps: Op[] = [
      ...s.rooms.map((room): Op => ({ op: 'room.add', room })), ...s.racks.map((rack): Op => ({ op: 'rack.add', rack })),
      ...Object.values(s.templates).map((template): Op => ({ op: 'template.put', template })),
      ...s.devices.map((device): Op => ({ op: 'device.add', device })), ...s.cables.map((cable): Op => ({ op: 'cable.add', cable })),
    ];
    let built = makeSite({ ...about, id: s.id, notes: s.notes, createdAt: s.createdAt });
    for (const op of steps) built = applyOps(built, [op], s.updatedAt).site;
    expect({ ...built, version: s.version }).toEqual(s);
    // Everything stays joined up: no room, rack or equipment type is mentioned that isn't there.
    for (const d of s.devices) expect(d.place.type === 'rack' ? s.racks.some((r) => d.place.type === 'rack' && r.id === d.place.rackId) : s.rooms.some((r) => d.place.type === 'room' && r.id === d.place.roomId), d.name).toBe(true);
    expect(Object.keys(s.templates).sort()).toEqual([...new Set(s.devices.map((d) => d.templateId))].sort());
  });
  it.each(['home', 'office', 'sample'] as const)('%s has a way to the internet for everything on the network', (starter) => {
    const s = make(starter);
    expect(online(s).filter((d) => !pathToInternet(s, d.id).service).map((d) => d.name)).toEqual([]);
    expect(networkMap(s).extra).toEqual([]); // and no loops
  });
  it.each(['blank', 'home', 'office'] as const)('%s claims nothing it can’t know', (starter) => {
    const s = make(starter);
    for (const d of s.devices) expect(d).toMatchObject({ status: 'to-confirm', ip: '', mac: '', hostname: '', serial: '', firmware: '', link: '', watch: false });
    for (const c of s.cables) expect(c).toMatchObject({ status: 'to-confirm', meters: null, speed: null, watts: null });
    if (starter !== 'blank') expect(s.notes).toMatch(/starting point/);
  });
  it('blank is one empty wall cabinet', () => {
    const s = make('blank');
    expect(s.rooms.map((r) => r.name)).toEqual(['Comms cupboard']);
    expect(s.racks).toEqual([expect.objectContaining({ name: 'Main rack', kind: 'wall', units: 12, inches: 19, roomId: s.rooms[0].id })]);
    expect([s.devices, s.cables, s.templates]).toEqual([[], [], {}]);
  });
  it('home is a set of shelves and the things around the house', () => {
    const s = make('home');
    expect(s.racks.map((r) => r.kind)).toEqual(['shelf']);
    expect(s.devices.filter((d) => d.place.type === 'rack').map((d) => d.kind).sort()).toEqual(['modem', 'router', 'storage', 'switch']);
    expect(s.devices.filter((d) => d.place.type === 'room').map((d) => d.kind).sort()).toEqual(['access-point', 'access-point', 'computer', 'tv']);
    for (const ap of s.devices.filter((d) => d.kind === 'access-point')) expect(wayOut(s, ap.name)).toEqual([ap.name, 'Switch', 'Router', 'Internet box']);
  });
  it('office runs everything through the patch panel to a cabinet on the wall', () => {
    const s = make('office');
    expect(s.racks).toEqual([expect.objectContaining({ kind: 'wall', units: 12 })]);
    expect(s.devices.filter((d) => d.place.type === 'rack').map((d) => d.kind).sort()).toEqual(['cable-manager', 'firewall', 'modem', 'patch-panel', 'shelf', 'switch', 'ups']);
    const around = s.devices.filter((d) => d.place.type === 'room');
    expect(around.length).toBe(10);
    // The internet box and the firewall share the shelf.
    const on = (name: string) => { const p = named(s, name).place; return p.type === 'rack' ? p.u : 0; };
    expect([on('Internet box'), on('Firewall')]).toEqual([on('Shelf'), on('Shelf')]);
    const map = networkMap(s);
    for (const d of around) {
      const up = map.parent.get(d.id)!;
      const throughPhone = named(s, 'Reception phone').id === up.deviceId;
      expect(up.link.panels, d.name).toEqual(throughPhone ? [] : [named(s, 'Patch panel A').id]);
    }
    expect(wayOut(s, 'Reception computer')).toEqual(['Reception computer', 'Reception phone', 'Main switch', 'Firewall', 'Internet box']);
  });
  it('a site from a file is put together again with every check, or turned away', () => {
    const at = '2026-12-02T00:00:00.000Z';
    expect(rebuildSite({ ...site, version: 40 }, at)).toEqual({ ...site, version: 1, updatedAt: at });
    const twice = { ...site, cables: [...site.cables, { ...site.cables[0], id: 'again' }] };
    expect(() => rebuildSite(twice)).toThrow('already has a cable in it');
    expect(() => rebuildSite({ ...site, racks: [] })).toThrow('That rack is no longer there.');
  });
  it('sample is the brewery under a new name', () => {
    const s = make('sample');
    expect(names(s)).toEqual(names(site));
    expect(wired(s)).toEqual(wired(site));
    expect(s.notes).toBe(site.notes);
    expect(wayOut(s, 'Till 1')).toEqual(wayOut(site, 'Till 1'));
  });
});
