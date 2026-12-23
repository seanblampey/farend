import { describe, expect, it } from 'vitest';
import { cablesToCsv, devicesToCsv, planCsv, sheetLayout } from './csv.ts';
import { demoSite } from './demo/site.ts';
import { portsOf } from './faceplate.ts';
import { describeEnd, lookup, templateOf } from './lookup.ts';
import { emptyLive, internetEnd, makeCable, makeDevice, makeRack, makeRoom, makeSite, placeEnd, portEnd } from './make.ts';
import { applyOps } from './ops.ts';
import type { Starter } from './routes.ts';
import { Ops, SearchHit, Site as SiteShape, type Host, type Op, type Site, type SiteLive } from './schema.ts';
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
    expect(first('core 30').detail).toBe('Nothing plugged in');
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
    expect(first('canning crew').detail).toBe('Nothing plugged in. Note: Kept free for the visiting canning crew.');
    expect(first('fermentation')).toMatchObject({ id: 'tank-control' });
    expect(first('fermentation').detail).toMatch(/^Brewhouse, Grey box beside tank 6\. Note: .*fermentation/);
    expect(first('SAMPLE-CORE-01')).toMatchObject({ id: 'core', detail: 'Main rack, unit 22. Serial number SAMPLE-CORE-01' });
    expect(first('sbc-nas')).toMatchObject({ id: 'storage', detail: 'Main rack, unit 11. Hostname sbc-nas' });
    const changed = applyOps(site, [
      { op: 'device.update', id: 'printer', patch: { asset: 'SB 0042' } },
      { op: 'port.update', deviceId: 'core', portId: 'lan-30', patch: { label: 'Stage box', vlan: 'Guests 40' } },
    ]).site;
    expect(first('sb0042', changed)).toMatchObject({ id: 'printer', detail: 'Office, by the kitchenette. Asset tag SB 0042' });
    expect(first('stage box', changed)).toMatchObject({ type: 'port', portId: 'lan-30', title: 'Core switch port 30', detail: 'Labelled Stage box. Nothing plugged in' });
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

/* ------------------------------------------------------------------ spreadsheets */

const empty = makeSite({ name: 'New place' });
/** Plans a sheet, checks the plan is one the server would take, and makes the changes. */
function load(s: Site, text: string): { site: Site; plan: ReturnType<typeof planCsv> } {
  const plan = planCsv(s, text);
  if (plan.ops.length) expect(Ops.parse(plan.ops)).toEqual(plan.ops);
  const done = plan.ops.length ? applyOps(s, plan.ops).site : s;
  expect(SiteShape.parse(done)).toEqual(done);
  return { site: done, plan };
}
/** Every cable as 'device port to device port', which is what has to survive a trip through a spreadsheet. */
const wired = (s: Site): string[] => s.cables.map((c) => [c.a, c.b].map((e) => `${describeEnd(s, e)}${e.type === 'port' && e.side === 'back' ? ' back' : ''}`).join(' to ')).sort();
const plainCables = (s: Site) => s.cables.map(({ id: _id, origin: _origin, ...c }) => c);
const named = (s: Site, name: string) => s.devices.find((d) => d.name === name)!;
const lines = (...rows: string[]): string => rows.join('\n');

describe('writing spreadsheets', () => {
  it('writes files a spreadsheet opens cleanly: BOM, CRLF, plain headings', () => {
    const text = cablesToCsv(site);
    expect(text.startsWith('\uFEFFFrom device,From port,To device,To port,Label,Type,Colour,Length (m),Speed,Power (W),VLAN,Status,Flagged because,Notes,From place,To place\r\n')).toBe(true);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    expect(text.split('\r\n').length).toBe(site.cables.length + 2);
    expect(text).toContain('Core switch,17,Patch panel A,17,A-17,Cat 6,Yellow,0.5,1 Gb,11.4,,Confirmed,,,"Main rack, unit 22","Main rack, unit 24"\r\n');
    expect(text).toContain('Patch panel A,17 back,Taproom access point,LAN,A-17,Cat 6,Blue,26,,,,Confirmed,,,"Main rack, unit 24","Taproom, Ceiling, above the bar"\r\n');
    expect(text).toContain('Fibre box,Fibre,Internet,,STREET FIBRE,"Fibre, single-mode",Yellow,40,,,,Confirmed,,,"Main rack, unit 16","Fibre to the premises, 250/100"\r\n');
  });
  it('lists every device with its details in words', () => {
    const rows = devicesToCsv(site).split('\r\n');
    expect(rows[0]).toBe('\uFEFFName,Kind,Maker,Model,Place,Status,Flagged because,IP,Hardware address (MAC),Hostname,Serial number,Asset tag,Firmware,Web page,Notes');
    expect(rows.length).toBe(site.devices.length + 2);
    expect(rows).toContain('Core switch,Switch,,48-port PoE switch,"Main rack, unit 22",Confirmed,,10.20.0.2,00:00:5e:00:53:01,sbc-core,SAMPLE-CORE-01,,7.1.66,https://10.20.0.2,');
    expect(rows.find((r) => r.startsWith('Car park camera'))).toContain(',Flagged,Drops out when it rains. Check the pole joint.,');
  });
  it('quotes what needs quoting, and never lets a cell run as a formula', () => {
    const nasty = ['=HYPERLINK("http://example.com","Click")', '+61 400 000 000', '-1', '@SUM(A1)', '\tTab first', '\rReturn first', '\nLine first', "'=already quoted", 'He said "no", twice;\nand left', ' space first'];
    const odd = applyOps(site, nasty.map((notes, i): Op => ({ op: 'cable.update', id: site.cables[i].id, patch: { notes } }))).site;
    const named2 = applyOps(odd, [{ op: 'device.update', id: 'core', patch: { name: '=1+1' } }]).site;
    for (const text of [cablesToCsv(named2), devicesToCsv(named2)]) {
      // Take the file apart the way a spreadsheet would, and look at how each cell starts.
      const cells = [...text.slice(1).matchAll(/(?:^|,|\r\n)(?:"((?:[^"]|"")*)"|([^",\r\n]*))/g)].map((m) => (m[1] ?? m[2]).replaceAll('""', '"'));
      expect(cells.filter((c) => /^[=+\-@\t\r\n]/.test(c))).toEqual([]);
      expect(cells).toContain("'=1+1");
    }
    expect(cablesToCsv(named2)).toContain('"He said ""no"", twice;\nand left"');
    const back = load({ ...named2, cables: [] }, cablesToCsv(named2));
    expect(back.plan.problems).toEqual([]);
    expect(back.site.cables.map((c) => c.notes).slice(0, nasty.length)).toEqual(nasty.map((n) => n.replace(/\r/g, '\n')));
  });
});

describe('reading spreadsheets', () => {
  it('reads back its own file without losing anything', () => {
    const rich = applyOps(site, [
      { op: 'port.update', deviceId: 'core', portId: 'lan-1', patch: { vlan: 'Tills 30' } },
      { op: 'cable.update', id: 'server-1', patch: { speed: 2500, meters: 1.25, color: '#123456', notes: 'Two lines,\nof "notes"' } },
      { op: 'cable.add', cable: makeCable({ a: portEnd('core', 'lan-30'), b: placeEnd('Wall jack behind the bar'), kind: 'other', status: 'flagged', flag: 'Loose' }) },
      { op: 'cable.add', cable: makeCable({ a: internetEnd('Spare line'), b: portEnd('nbn', 'data-4'), kind: 'phone' }) },
    ]).site;
    const text = cablesToCsv(rich);
    // Into the same site with its cables pulled out.
    const bare = { ...rich, cables: [], devices: rich.devices.map((d) => (d.id === 'core' ? { ...d, ports: {} } : d)) };
    const again = load(bare, text);
    expect(again.plan.problems).toEqual([]);
    expect(again.plan.summary).toBe('68 cables');
    expect(plainCables(again.site)).toEqual(plainCables(rich));
    expect(named(again.site, 'Core switch').ports['lan-1'].vlan).toBe('Tills 30');
    // Into the site it came from: everything is already there.
    expect(planCsv(rich, text)).toEqual({ ops: [], summary: 'Nothing new. All 68 cables are already in the record', problems: [] });
    // Into a site that has never heard of any of it.
    const fresh = load(empty, text);
    expect(fresh.plan.problems).toEqual([]);
    expect(wired(fresh.site)).toEqual(wired(rich));
    expect(fresh.site.devices.filter((d) => named(rich, d.name).kind !== d.kind).map((d) => `${d.name}: ${d.kind}`)).toEqual([]);
    expect(planCsv(fresh.site, text).ops).toEqual([]);
  });
  it('reads a hand-typed sheet and makes the devices it mentions', () => {
    const { site: s, plan } = load(empty, lines(
      'Switch,Port,Connected to,Cable ID,Color',
      'SW1,1,PP-A port 1,L1,blue', 'SW1,2,PP-A port 2,L2,Yellow', 'SW1,24,Office AP,L3,GRAY', 'sw 1,3,NVR,L4,#112233',
    ));
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toBe('4 cables and 4 new devices');
    expect(s.devices.map((d) => [d.name, d.kind])).toEqual([['SW1', 'switch'], ['PP-A', 'patch-panel'], ['Office AP', 'access-point'], ['NVR', 'recorder']]);
    expect(s.devices.every((d) => d.status === 'to-confirm')).toBe(true);
    expect(s.cables.map((c) => [c.label, c.color, c.status, c.origin])).toEqual([['L1', '#2563c9', 'to-confirm', 'import'], ['L2', '#f5b80c', 'to-confirm', 'import'], ['L3', '#8c9594', 'to-confirm', 'import'], ['L4', '#112233', 'to-confirm', 'import']]);
    expect(wired(s)[2]).toBe('SW1 port 24 to Office AP port LAN');
  });
  it('takes headings in any order and any sensible wording, whatever separates the cells', () => {
    const want = ['Core port 7 to Printer port LAN'];
    const sheets = {
      semicolon: 'To device;From port;Label;From device\r\nPrinter;7;P-7;Core\r\n',
      tab: '\uFEFFDevice\tPort\tFar end\tLabel\nCore\t7\tPrinter\tP-7',
      hinted: 'sep=;\nDevice;Port;Connected to;Cable ID\nCore;7;Printer;P-7',
      titled: 'Comms room patching\nUpdated by hand,,,\n\nSource device,Source port,Destination,Cable label\nCore,7,Printer,P-7',
      pairs: 'Switch,Switch port,Device,Cable number\nCore,7,Printer,P-7',
      twice: 'Device,Port,Device,Port,Tag\nCore,7,Printer,LAN,P-7',
      ends: 'A end,Port A,B end,Port B,Ref\nCore,7,Printer,,P-7',
      loud: 'FROM DEVICE , FROM PORT, TO DEVICE ,TO PORT,LABEL\n CORE ,Port 7, printer,lan, P-7 ',
      names: 'Switch name,Port,Host name,Label\nCore,7,Printer,P-7',
      netbox: 'side_a_device,side_a_type,side_a_name,side_b_device,side_b_type,side_b_name,type,status,label\nCore,dcim.interface,GigabitEthernet1/0/7,Printer,dcim.interface,LAN,cat6,connected,P-7',
    };
    const base = load(empty, 'Device,Port,Connected to\nCore switch,8,Printer').site;
    const known = applyOps(base, [{ op: 'device.update', id: named(base, 'Core switch').id, patch: { name: 'Core' } }, { op: 'cable.remove', id: base.cables[0].id }]).site;
    for (const [how, text] of Object.entries(sheets)) {
      const { site: s, plan } = load(known, text);
      expect(plan.problems, how).toEqual([]);
      expect([wired(s), s.cables[0].label], how).toEqual([want, 'P-7']);
      expect(s.devices.length, how).toBe(2);
    }
  });
  it('reads the details of each cable the way people write them', () => {
    const { site: s, plan } = load(empty, lines(
      'From device;From port;To device;To port;Type;Colour;Length;Speed;VLAN;Notes;IP;MAC',
      'Switch;1;Server;NIC 1;CAT6A;light blue;0,5;10GbE;20;"Runs behind',
      'the ""big"" shelf";10.20.0.10;00-00-5E-00-53-10',
      'Switch;2;Camera;;cat 5;Red;6 ft;100M;Cameras;;10.20.0.20/24;0000.5e00.5311',
      'Switch;SFP+ 1;Core switch;SFP+ 1;OM4;teal;30 m;10000;;;;',
      'Switch;3;Desk phone;;string;mauve;long;-;;;;',
    ));
    expect(plan.problems).toEqual([]);
    const [a, b, c, d] = s.cables;
    expect(a).toMatchObject({ kind: 'cat6a', color: '#2563c9', meters: 0.5, speed: 10_000, notes: 'Runs behind\nthe "big" shelf' });
    expect(b).toMatchObject({ kind: 'cat5e', color: '#c8322b', meters: 1.83, speed: 100 });
    expect(c).toMatchObject({ kind: 'fiber-multi', color: '#2bb3b8', meters: 30, speed: 10_000 });
    // What can't be understood is kept in words rather than thrown away.
    expect(d).toMatchObject({ kind: 'other', meters: null, speed: null, notes: 'Type: string. Colour: mauve. Length: long.' });
    expect(named(s, 'Server')).toMatchObject({ ip: '10.20.0.10', mac: '00:00:5e:00:53:10' });
    expect(named(s, 'Camera')).toMatchObject({ ip: '10.20.0.20', mac: '00:00:5e:00:53:11' });
    expect(named(s, 'Switch').ports).toMatchObject({ 'lan-1': { vlan: '20' }, 'lan-2': { vlan: 'Cameras' } });
  });
  it('understands lengths with the unit beside them, and colours without a hash', () => {
    const { site: s } = load(empty, 'From device,From port,To device,Color,Length,Length unit\nSW1,1,Printer,2BB3B8,50,cm\nSW1,2,Till,,10,ft');
    expect(s.cables.map((c) => [c.color, c.meters])).toEqual([['#2bb3b8', 0.5], ['#2563c9', 3.05]]);
  });
  it('gives a room or an address to the thing it is about, never to the switch', () => {
    const sheets = [
      'Device,Room,IP,Switch,Port\nTill 1,Bar,10.20.0.31,SW1,1\nTill 2,Shop,10.20.0.32,SW1,2',
      'Switch,Port,Room,Host name,IP\nSW1,1,Bar,Till 1,10.20.0.31\nSW1,2,Shop,Till 2,10.20.0.32',
      'Room,Device,IP address,Switch,Switch port\nBar,Till 1,10.20.0.31,SW1,1\nShop,Till 2,10.20.0.32,SW1,2',
    ];
    for (const text of sheets) {
      const { site: s, plan } = load(empty, text);
      expect(plan.problems, text).toEqual([]);
      expect(s.cables.length, text).toBe(2);
      const about = s.devices.map((d) => [d.name, d.place.type === 'room' && d.place.spot, d.ip]);
      expect(about.sort(), text).toEqual([['SW1', '', ''], ['Till 1', 'Bar', '10.20.0.31'], ['Till 2', 'Shop', '10.20.0.32']]);
    }
    const { site: both } = load(empty, 'Switch,Location,Port,Device,Location\nSW1,Comms room,1,Till 1,Bar');
    expect(both.devices.map((d) => [d.name, d.place.type === 'room' && d.place.spot])).toEqual([['SW1', 'Comms room'], ['Till 1', 'Bar']]);
  });
  it('takes a room, a desk or a wall jack as the far end when that is all there is', () => {
    const ends = (text: string) => { const { site: s, plan } = load(empty, text); expect(plan.problems).toEqual([]); return s.cables.map((c) => c.b); };
    expect(ends('Switch,Port,Wall jack\nSW1,1,Lounge left\nSW1,2,Lounge right')).toEqual([placeEnd('Lounge left'), placeEnd('Lounge right')]);
    expect(ends('Switch,Port,Room,Desk\nSW1,1,3,12\nSW1,2,Reception,')).toEqual([placeEnd('Room 3, Desk 12'), placeEnd('Reception')]);
  });
  it('reads a patch schedule, where one row says what is on both sides of a panel', () => {
    const text = lines(
      'Patch panel,Panel port,Room,Outlet,Switch,Switch port,VLAN,Cable ID,Colour,Notes',
      'PP1,1,Reception,A-01,SW1,1,10,L-1,Yellow,Front desk',
      ',2,Reception,A-02,SW1,2,10,L-2,Yellow,',
      ',3,Store,A-03,,,,L-3,,Not patched in',
      ',4,,,SW1,4,,L-4,Red,Nobody knows where this goes',
      ',5,,,Spare,,,,,', // nothing on either side
      ',6,Store,A-06,SW1,2,,L-6,,', // that switch port is taken, but the wiring behind is still right
    );
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([{ row: 7, message: 'SW1 port 2 is already used by row 3.' }]);
    expect(plan.summary).toBe('7 cables and 2 new devices');
    expect(wired(s)).toEqual([
      'PP1 port 1 back to Reception, A-01', 'PP1 port 2 back to Reception, A-02', 'PP1 port 3 back to Store, A-03', 'PP1 port 6 back to Store, A-06',
      'SW1 port 1 to PP1 port 1', 'SW1 port 2 to PP1 port 2', 'SW1 port 4 to PP1 port 4',
    ]);
    expect(s.devices.map((d) => [d.name, d.kind])).toEqual([['SW1', 'switch'], ['PP1', 'patch-panel']]);
    expect(named(s, 'SW1').ports).toMatchObject({ 'lan-1': { vlan: '10' }, 'lan-2': { vlan: '10' } });
    // The colour is the lead's. What is written down is about the far end, unless there isn't one.
    expect(s.cables.map((c) => [c.label, c.color, c.notes])).toEqual([
      ['L-1', '#f5b80c', ''], ['L-1', '#2563c9', 'Front desk'], ['L-2', '#f5b80c', ''], ['L-2', '#2563c9', ''],
      ['L-3', '#2563c9', 'Not patched in'], ['L-4', '#c8322b', 'Nobody knows where this goes'], ['L-6', '#2563c9', ''],
    ]);
    expect(planCsv(s, text).ops).toEqual([]); // the same file again changes nothing
  });
  it('reads a schedule that names the switch, the panel and the thing on the end, in any order', () => {
    const want = ['PP1 port 1 back to Phone 1 port LAN', 'PP1 port 2 back to Desk by the window', 'SW1 port 1 to PP1 port 1', 'SW1 port 2 to PP1 port 2', 'SW1 port 3 to Printer port LAN'];
    const sheets = [
      lines('Switch,Port,Patch panel,Port,Device,Room', 'SW1,1,PP1,1,Phone 1,Reception', 'SW1,2,PP1,2,,Desk by the window', 'SW1,3,,,Printer,Store'), // the printer has a lead of its own
      lines('Room,Device,Patch panel,Panel port,Switch,Switch port', 'Reception,Phone 1,PP1,1,SW1,1', 'Desk by the window,,PP1,2,SW1,2', 'Store,Printer,,,SW1,3'),
    ];
    const panels = load(empty, 'Patch panel A,Port,Patch panel B,Port,Room\nPP1,1,PP2,1,Store'); // no telling which panel the room is behind
    expect(wired(panels.site)).toEqual(['PP1 port 1 back to PP2 port 1 back']);
    for (const text of sheets) {
      const { site: s, plan } = load(empty, text);
      expect(plan.problems, text).toEqual([]);
      expect(wired(s), text).toEqual(want);
      expect(s.devices.map((d) => [d.name, d.place.type === 'room' && d.place.spot]).sort(), text).toEqual([['PP1', ''], ['Phone 1', 'Reception'], ['Printer', 'Store'], ['SW1', '']]);
    }
  });
  it('matches what is already there, ignoring case and spacing', () => {
    const { site: s, plan } = load(site, lines(
      'Device,Port,Far end,Far port,Label',
      'CORE  SWITCH,30,brew server,nic3,X-1', 'core switch,sfp+3,Office Switch,SFP 2,X-2', 'Core switch,Gi1/0/31,Backup storage,LAN 2,X-3', "Manager's computer,,Patch panel b,20,X-4",
    ));
    expect(plan.problems.map((p) => p.row)).toEqual([5]); // that computer's only port already goes to the phone
    expect(plan.summary).toBe('3 cables');
    expect(wired(s).filter((w) => !wired(site).includes(w))).toEqual(['Core switch port 30 to Brew server port NIC 3', 'Core switch port 31 to Backup storage port LAN 2', 'Core switch port SFP+ 3 to Office switch port SFP+ 2']);
    expect(s.devices.length).toBe(site.devices.length);
  });
  it('says which rows it can’t use and why, and carries on with the rest', () => {
    const { site: s, plan } = load(site, lines(
      'From device,From port,To device,To port,Label,IP',
      'Core switch,17,Spare laptop,,A,', // busy
      'Core switch,99,Spare laptop,,B,', // no such port
      'Core switch,,Spare laptop,,C,', // which port?
      'Core switch,31,,,D,', // no far end
      ',,,,,', // blank rows are not a problem
      'Core switch,32,Core switch,32,E,', // same port
      'Core switch,33,Kiosk,,F,10.20.0.999', // the cable is fine, the address isn't
      'Core switch,33,Till 9,,G,', // used by a row above
      'Cable tidy,1,Kiosk,,H,', // three of those
      'Core switch,34,Spare,,,', // an unused port
      'Core switch,35,,,,',
      'Core switch,36,Till 9,,I,',
    ));
    expect(plan.problems).toEqual([
      { row: 2, message: 'Core switch port 17 already has a cable in it, going to Patch panel A port 17.' },
      { row: 3, message: 'Core switch does not have a port called 99.' },
      { row: 4, message: 'Say which port on Core switch this plugs into.' },
      { row: 5, message: 'This row does not say what is on the far end.' },
      { row: 7, message: 'Both ends of this row are the same port.' },
      { row: 8, message: '10.20.0.999 is not an IP address, so it was left out. The cable is still added.' },
      { row: 9, message: 'Core switch port 33 is already used by row 8.' },
      { row: 10, message: 'There are 3 devices called Cable tidy, so there is no telling which one this means. Give each its own name first.' },
    ]);
    expect(plan.summary).toBe('2 cables and 2 new devices');
    expect(s.cables.slice(-2).map((c) => c.label)).toEqual(['F', 'I']);
    expect(s.devices.map((d) => d.name)).not.toContain('Spare laptop'); // only mentioned in rows that can't be used
  });
  it('updates cables that are already recorded instead of adding them twice', () => {
    const { site: s, plan } = load(site, lines('From device,From port,To device,To port,Label,Length,Notes', 'Patch panel A,17,Core switch,17,A-17 NEW,1,', 'Core switch,41,Brew server,,,,Swap this one'));
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toBe('Changes to 2 cables');
    expect(plan.ops).toEqual([
      { op: 'cable.update', id: 'lead-core-17', patch: { label: 'A-17 NEW', meters: 1 } },
      { op: 'cable.update', id: 'server-1', patch: { notes: 'Swap this one' } },
    ]);
    expect(s.cables.length).toBe(site.cables.length);
  });
  it('takes a room on a sheet for whatever is on record in that room', () => {
    // A schedule from before anyone wrote down what is on the far ends.
    const schedule = (...rooms: string[]) => lines('Patch panel,Port,Room,Outlet,Switch,Port', ...rooms.map((room) => `Patch panel A,17,${room},Core switch,17`));
    for (const room of ['Taproom,', 'TAP ROOM,3']) expect(planCsv(site, schedule(room)), room).toEqual({ ops: [], problems: [], summary: 'Nothing new. All 2 cables are already in the record' });
    // The rack counts as being in its room.
    expect(planCsv(site, 'Switch,Port,Room\nCore switch,47,Comms cupboard')).toMatchObject({ ops: [], problems: [] });
    // Another room is news. So is a room that only starts the same.
    for (const room of ['Office,', 'Tap,']) expect(planCsv(site, schedule(room)).problems, room).toEqual([{ row: 2, message: 'Patch panel A port 17 already has a cable in it, going to Taproom access point port LAN.' }]);
    // The panel being in that room doesn't make the far end be there.
    const { site: near } = load(empty, 'From device,From port,From place,To device,To place\nPanel,3 back,Store,Telly,Bar');
    expect(planCsv(near, 'Patch panel,Port,To place\nPanel,3,Store')).toMatchObject({ ops: [], problems: [{ row: 2, message: 'Panel port 3 already has a cable in it, going to Telly port LAN.' }] });
    expect(planCsv(near, 'Patch panel,Port,To place\nPanel,3,Bar')).toMatchObject({ ops: [], problems: [] });
  });
  it('picks the right side of a patch panel', () => {
    const { site: s, plan } = load(empty, lines(
      'Device,Port,Connected to,Port', 'Patch panel A,1,Till 1,', 'Core switch,1,Patch panel A,1', 'Core switch,2,Patch panel A,2', 'Patch panel A,2,Wall jack by the door,',
      'Patch panel A,3,Patch panel B,3', 'Core switch,3,Patch panel A,3 front', 'Patch panel B,3,Reception PC,', 'Patch panel A,1,Core switch,9',
    ));
    expect(wired(s)).toEqual([
      'Core switch port 1 to Patch panel A port 1', 'Core switch port 2 to Patch panel A port 2', 'Core switch port 3 to Patch panel A port 3',
      'Patch panel A port 1 back to Till 1 port LAN', 'Patch panel A port 2 back to Wall jack by the door', 'Patch panel A port 3 back to Patch panel B port 3 back', 'Patch panel B port 3 to Reception PC port LAN',
    ]);
    expect(plan.problems).toEqual([{ row: 9, message: 'Patch panel A port 1 is already used by rows 2 and 3.' }]);
    // Two far ends on one panel port is a slip in the sheet, unless it says there is one on each side.
    const twice = load(empty, lines('Panel,Port,Device,Room', 'PP1,3,Bar camera,', 'PP1,3,Store camera,', 'PP1,4,,Bar', 'PP1,4,,Store', 'PP1,5 back,Shed camera,', 'PP1,5 front,Yard camera,', 'PP1,3,SW1 port 3,'));
    expect(twice.plan.problems).toEqual([{ row: 3, message: 'PP1 port 3 is already used by row 2.' }, { row: 5, message: 'PP1 port 4 is already used by row 4.' }]);
    expect(wired(twice.site)).toEqual(['PP1 port 3 back to Bar camera port LAN', 'PP1 port 3 to SW1 port 3', 'PP1 port 4 back to Bar', 'PP1 port 5 back to Shed camera port LAN', 'PP1 port 5 to Yard camera port LAN']);
    expect(planCsv(empty, 'Patch panel,Port,Far end,Far port\nPP1,1,PP1,1 back').problems).toEqual([{ row: 2, message: 'Both ends of this row are the same port.' }]);
  });
  it('fills in the device name where a merged cell left it blank', () => {
    const { site: s, plan } = load(empty, 'Switch,Port,Device\nSW1,1,Till 1\n,2,Till 2\n,3,Till 3\nSW2,1,Till 4\n,2,Till 5');
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 1 to Till 1 port LAN', 'SW1 port 2 to Till 2 port LAN', 'SW1 port 3 to Till 3 port LAN', 'SW2 port 1 to Till 4 port LAN', 'SW2 port 2 to Till 5 port LAN']);
    expect(wired(load(empty, 'Switch,Port,Patch panel,Panel port\nSW1,1,PP1,1\n,2,,2\n,3,,3').site)).toEqual(['SW1 port 1 to PP1 port 1', 'SW1 port 2 to PP1 port 2', 'SW1 port 3 to PP1 port 3']);
  });
  it('gives new gear enough ports for the highest one mentioned', () => {
    const { site: s, plan } = load(empty, lines('Device,Port,Far end', 'SW1,48,Till 1', 'SW2,5,Till 2', 'PP-A,40,Till 3', 'PP-B,2,Till 4', 'Mystery box,30,Till 5', 'SW3,26,Till 6', 'SW3,1,Till 7'));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toContain('SW3 port SFP 2 to Till 6 port LAN'); // a 24-port switch with two slots, not a 48-port one
    const network = (name: string) => [...portsOf(templateOf(s, named(s, name))).values()].filter((p) => p.kind === 'rj45').length;
    expect(network('SW1')).toBeGreaterThanOrEqual(48);
    expect(network('PP-A')).toBeGreaterThanOrEqual(40);
    expect(network('PP-B')).toBeLessThanOrEqual(24);
    expect(named(s, 'Mystery box').kind).toBe('switch'); // nothing else has 30 ports
  });
  it('lets new gear keep the port names the sheet uses, and only new gear', () => {
    const text = lines('Device,Port,Far end,Far port', 'SW1,Uplink,Mystery box,WAN', 'SW1,2,Server,eth0', 'SW1,3,Server,eth1', 'SW1,4,PP1,PP1-07', 'SW1,Gi1/0/5,Till,LAN');
    const { site: s, plan } = load(empty, text);
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 2 to Server port eth0', 'SW1 port 3 to Server port eth1', 'SW1 port 4 to PP1 port PP1-07', 'SW1 port 5 to Till port LAN', 'SW1 port Uplink to Mystery box port WAN']);
    expect(Object.keys(named(s, 'PP1').ports)).toEqual(['p-7']);
    expect(Object.entries(named(s, 'Server').ports).map(([id, n]) => [id, n.label])).toEqual([['nic-1', 'eth0'], ['nic-2', 'eth1']]);
    const nought = load(empty, ['Switch,Port,Device', ...Array.from({ length: 48 }, (_, i) => `SW9,ge-0/0/${i},Till ${i}`)].join('\n')); // some makers count from nought
    expect(nought.plan.problems).toEqual([]);
    expect(nought.site.cables.map((c) => c.a.type === 'port' && c.a.portId)).toEqual(Array.from({ length: 48 }, (_, i) => `lan-${i + 1}`));
    expect(planCsv(s, text).ops).toEqual([]);
    expect(planCsv(s, cablesToCsv(s)).ops).toEqual([]);
    expect(planCsv(s, 'Device,Port,Far end,Far port\nSW1,1,Server,iLO').problems).toEqual([{ row: 2, message: 'Server does not have a port called iLO.' }]);
    expect(planCsv(s, 'Device,Port,Far end,Far port\nSW1,1,Server,eth0').problems).toEqual([{ row: 2, message: 'Server port eth0 already has a cable in it, going to SW1 port 2.' }]);
  });
  it('guesses what a new device is from its name', () => {
    const names = {
      SW1: 'switch', 'Server room switch': 'switch', 'Camera switch 2': 'switch', 'PP-A': 'patch-panel', 'Patch 3': 'patch-panel', AP: 'access-point', 'AP03 Lounge': 'access-point', 'Hall access point': 'access-point', 'Lobby Wi-Fi': 'access-point',
      'FW-01': 'firewall', 'Main router': 'router', 'NBN box': 'modem', ESXi: 'server', 'NAS 2': 'storage', NVR: 'recorder', 'Camera recorder': 'recorder', 'Rack UPS': 'ups', 'Door camera': 'camera', 'Front desk phone': 'phone',
      'Label printer': 'printer', 'Reception PC': 'computer', "Sam's laptop": 'laptop', 'Lounge TV': 'tv', Telly: 'tv', 'Sonos Kitchen': 'speaker', 'Till 3': 'till', 'Tank controller': 'controller', 'Cold store sensor': 'sensor', 'Side door reader': 'door', Gizmo: 'other',
    };
    const { site: s } = load(empty, ['Device,Port,Far end', ...Object.keys(names).map((n, i) => `Core switch,${i + 1},${n}`)].join('\n').replace('PP-A', 'PP-A port 1').replace('Patch 3', 'Patch 3 port 1').replace(/SW1$/m, 'SW1 port 1').replace('Server room switch', 'Server room switch port 1').replace('Camera switch 2', 'Camera switch 2 port 1'));
    expect(Object.fromEntries(s.devices.filter((d) => d.name !== 'Core switch').map((d) => [d.name, d.kind]))).toEqual(names);
  });
  it('never mistakes one port for another', () => {
    const at = (port: string) => { const p = planCsv(site, `Device,Port,Far end\nCore switch,${port},Kiosk`); const c = p.ops.find((o) => o.op === 'cable.add'); return c?.op === 'cable.add' && c.cable.a.type === 'port' ? c.cable.a.portId : p.problems[0]?.message; };
    expect(at('Gi1/0/31')).toBe('lan-31');
    expect(at('1/31')).toBe('lan-31');
    expect(at('3/4')).toBe('lan-4'); // not port 34
    expect(at('31.0')).toBe('lan-31'); // a number a spreadsheet has been at, not port 310
    expect(at('Port 031')).toBe('lan-31');
    expect(at('SFP+ 3')).toBe('sfp-3');
    expect(at('sfp-4')).toBe('sfp-4');
    expect(at('WAN 3')).toBe('Core switch does not have a port called WAN 3.');
    expect(at('Te1/1/3')).toBe('sfp-3');
    expect([at('51'), at('Port 52'), at('Gi1/0/51')]).toEqual(['sfp-3', 'sfp-4', 'sfp-3']); // makers count on into the slots
    expect(at('49')).toBe('Core switch port SFP+ 1 already has a cable in it, going to Packaging switch port SFP+ 1.');
    expect(at('53')).toBe('Core switch does not have a port called 53.');
    expect(at('spare one')).toBe('Core switch does not have a port called spare one.');
  });
  it('plugs in power as well, and never into a network port', () => {
    const { site: s, plan } = load(empty, lines(
      'From device,From port,To device,To port,Type', 'Battery backup,1,PDU left,In,Power', 'PDU left,3,Server,Power 1,C13',
      'PDU left,4,Server,,', 'Core switch,1,Server,,', // no port named: the lead goes where it fits
      'Core switch,2,PDU left,5,', // a mix-up
    ));
    expect(s.devices.map((d) => d.kind)).toEqual(['ups', 'pdu', 'server', 'switch']);
    expect(s.cables.map((c) => c.kind)).toEqual(['power', 'power', 'power', 'cat6']);
    expect(wired(s)).toEqual(['Battery backup port 1 to PDU left port In', 'Core switch port 1 to Server port NIC 1', 'PDU left port 3 to Server port Power 1', 'PDU left port 4 to Server port Power 2']);
    expect(plan.problems).toEqual([{ row: 6, message: 'Core switch port 2 can’t be joined to PDU left port 5. One of those is for power and the other isn’t.' }]);
    const outlets = load(empty, 'Device,Port,Far end,Far port\nPDU,Outlet 3,Server,PSU 2\nPDU,Socket 4,Server,\nSwitch,1,Server,Port 1').site;
    expect(wired(outlets)).toEqual(['PDU port 3 to Server port Power 2', 'PDU port 4 to Server port Power 1', 'Switch port 1 to Server port NIC 1']);
  });
  it('says so when the drawing of something has no power socket', () => {
    const { plan } = load(site, 'Device,Port,Far end,Type\nPower strip,3,Core switch,Power\nPower strip,4,Brew server,Power');
    expect(plan.problems).toEqual([{ row: 2, message: 'Core switch is drawn without anywhere to plug in power.' }]);
    expect(plan.summary).toBe('1 cable');
  });
  it('picks the usual cable when the sheet does not say', () => {
    const { site: s } = load(site, 'Device,Port,Far end,Far port,Colour\nCore switch,SFP+ 3,Office switch,SFP+ 2,\nCore switch,SFP+ 4,Packaging switch,SFP+ 2,Purple\nCore switch,30,Backup storage,LAN 2,');
    expect(s.cables.slice(-3).map((c) => [c.kind, c.color])).toEqual([['dac', '#2b3032'], ['dac', '#7a4fbf'], ['cat6', '#2563c9']]);
  });
  it('tells apart new devices that share a name but not a place', () => {
    const { site: s } = load(empty, 'Switch,Port,Device,Location\nSW1,1,Printer,Office\nSW1,2,Printer,Warehouse\nSW1,3,Till,Shop\nSW2,1,Phone,');
    expect(s.devices.map((d) => [d.name, d.place.type === 'room' && d.place.spot])).toEqual([['SW1', ''], ['Printer', 'Office'], ['Printer', 'Warehouse'], ['Till', 'Shop'], ['SW2', ''], ['Phone', '']]);
  });
  it('knows the same new device under two spellings, wherever it is mentioned', () => {
    const { site: s, plan } = load(empty, 'Switch,Port,Device,Location\nSW1,1,NAS-1,Hall\nSW1,2,nas 1,Hall\nSW1,3,nas 1,Shed');
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 1 to NAS-1 port LAN 1', 'SW1 port 2 to NAS-1 port LAN 2', 'SW1 port 3 to nas 1 port LAN 1']);
  });
  it('never makes two of a switch or a panel because the rooms differ', () => {
    const { site: s, plan } = load(empty, 'Switch,Location,Port,Device\nSwitch,Hall,1,Till 1\nSwitch,Shed,1,Till 2\nSwitch,Shed,2,Till 3');
    expect(plan.problems).toEqual([{ row: 3, message: 'Switch port 1 is already used by row 2.' }]); // better said than guessed at
    expect(s.devices.map((d) => [d.name, d.place.type === 'room' && d.place.spot])).toEqual([['Switch', 'Hall'], ['Till 1', ''], ['Till 3', '']]);
  });
  it('uses an address as a name when there is nothing better, but only a real one', () => {
    const { site: s, plan } = load(empty, 'Switch,Port,Device,IP,MAC\nSW1,1,,10.20.0.31,\nSW1,2,,,0000.5e00.5332\nSW1,3,,DHCP,\nSW1,4,Till,DHCP,\nSW1,5,Kiosk,ask Robin,');
    expect(s.devices.map((d) => [d.name, d.ip, d.mac])).toEqual([['SW1', '', ''], ['10.20.0.31', '10.20.0.31', ''], ['00:00:5e:00:53:32', '', '00:00:5e:00:53:32'], ['Till', '', ''], ['Kiosk', '', '']]);
    expect(plan.problems).toEqual([{ row: 6, message: 'ask Robin is not an IP address, so it was left out. The cable is still added.' }]);
  });
  it('finds a very long name again the next time', () => {
    const text = `Switch,Port,Device,Device port\nSW1,1,${'Very long name '.repeat(12)},${'Very long port '.repeat(9)}`;
    expect(planCsv(load(empty, text).site, text)).toMatchObject({ ops: [], problems: [] });
  });
  it('puts new devices in the room the sheet gives', () => {
    const s = load(applyOps(empty, [{ op: 'room.add', room: makeRoom('Taproom', 'tap') }]).site, 'Switch,Port,Device,Location\nSW1,1,Till 1,taproom\nSW1,2,Till 2,"Taproom, front bar"\nSW1,3,Till 3,Shed\nSW1,4,,Wall behind the bar').site;
    expect(named(s, 'Till 1').place).toEqual({ type: 'room', roomId: 'tap', spot: '' });
    expect(named(s, 'Till 2').place).toEqual({ type: 'room', roomId: 'tap', spot: 'front bar' });
    expect(named(s, 'Till 3').place).toEqual({ type: 'room', roomId: null, spot: 'Shed' });
    expect(s.cables[3].b).toEqual({ type: 'place', text: 'Wall behind the bar' });
  });
  it('owns up when the sheet does not say which port', () => {
    const { site: s, plan } = load(site, 'Device,Port,Connected to\nCore switch,30,Brew server');
    expect(plan.problems).toEqual([]);
    expect(s.cables.at(-1)).toMatchObject({ b: portEnd('server', 'nic-3'), status: 'to-confirm', notes: 'The spreadsheet did not say which port on Brew server.' });
  });
  it('says what it took each column for, so a page can show that before anything is saved', () => {
    const readAs = (text: string) => sheetLayout(text).headings.map((h) => `${h.heading}: ${h.as}`);
    expect(readAs('Cabling 2026,,,,,\n\nPatch panel;Port;Room;;Outlet;Switch;Port;Fitted by\nA;1;Bar;;3;Core;7;Kim'))
      .toEqual(['Patch panel: via.device', 'Port: via.port', 'Room: to.place', 'Outlet: to.place', 'Switch: from.device', 'Port: from.port', 'Fitted by: null']);
    expect(sheetLayout(cablesToCsv(demoSite())).headings.filter((h) => !h.as)).toEqual([]);
    // With nothing it knows, it still tells the columns apart.
    expect(readAs('Kitchen\tBathroom\nHot\tCold')).toEqual(['Kitchen: null', 'Bathroom: null']);
    expect(readAs('')).toEqual([]);
  });
  it('hands back any row by its number in the spreadsheet', () => {
    const { row } = sheetLayout('\uFEFFsep=;\nSwitch;Port;Device\nCore;7;"Taproom ""big""\nTV"\n;;\nCore;8;Till');
    expect([row(2), row(3), row(4), row(99)]).toEqual([['Core', '7', 'Taproom "big" TV'], ['', '', ''], ['Core', '8', 'Till'], []]);
  });
  it('explains files it can’t read at all', () => {
    const said = (text: string) => { const p = planCsv(site, text); expect(p.ops).toEqual([]); return p.problems[0]; };
    expect(said('')).toEqual({ row: 1, message: 'This file is empty.' });
    expect(said('PK\u0003\u0004rest of a workbook').message).toMatch(/^This is an Excel workbook\./);
    expect(said('Colour,Size\nred,big').message).toMatch(/^Farend can’t tell which columns/);
    expect(said(devicesToCsv(site)).message).toMatch(/^Farend can’t tell which columns/);
    expect(said('From device,From port,To device\n').message).toMatch(/no rows under the headings/);
    expect(planCsv(site, 'Device,Port,Far end\nCore switch,30,Kiosk\nCore switch,31,"Till 9\nCore switch,32,Till 8').problems.at(-1)).toEqual({ row: 3, message: 'A quote mark on this row is never closed, so nothing after it could be read.' });
  });
  it('stays within what one change can carry, and picks up where it left off', () => {
    const many = ['Device,Port,Far end', ...Array.from({ length: 2600 }, (_, i) => `SW${Math.floor(i / 48)},${(i % 48) + 1},Till ${i}`)].join('\n');
    const one = load(empty, many);
    expect(one.plan.ops.length).toBeLessThanOrEqual(5000);
    expect(one.plan.problems.at(-1)?.message).toMatch(/import the same file again/);
    const two = load(one.site, many);
    expect(two.plan.problems).toEqual([]);
    expect(two.site.cables.length).toBe(2600);
  });
});

/* ------------------------------------------------------------------ ready-made sites */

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
