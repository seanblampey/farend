// Lists of devices out of other programs, and ones that people keep themselves.
import { describe, expect, it } from 'vitest';
import { planCsv } from '../../csv.ts';
import { demoSite } from '../../demo/site.ts';
import { templateOf, whereIs } from '../../lookup.ts';
import { applyOps } from '../../ops.ts';
import type { Site } from '../../schema.ts';
import { empty, lines, load, named } from '../test-kit.ts';

const site = demoSite();
const where = (s: Site, name: string): string => whereIs(s, named(s, name), true);
const facts = (s: Site, name: string) => { const { id: _i, templateId: _t, ports: _p, watch: _w, place: _l, ...d } = named(s, name); return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== '')); };

describe('a list out of a router or a controller', () => {
  const clients = lines(
    'Name,Hostname,MAC Address,IP Address,Vendor,Connection,Network,Last seen',
    'Till 1,till-1,00:00:5E:00:53:0B,10.20.0.131,Sample Works,Wired,Default,2 minutes ago',
    'Till 2,TILL-2.sbc.local,00-00-5E-00-53-0C,10.20.0.199,Sample Works,Wired,Default,2 minutes ago',
    'iPhone,iPhone,00:00:5e:00:53:71,10.20.0.171,Apple,WiFi,Guests,1 day ago',
    'iPhone,iPhone,00:00:5e:00:53:72,10.20.0.172,Apple,WiFi,Guests,1 day ago',
    ',ESP_4F21,00:00:5e:00:53:73,10.20.0.173,,WiFi,Default,1 day ago',
    '00:00:5e:00:53:74,,00:00:5e:00:53:74,10.20.0.174,,WiFi,Default,1 day ago',
    'Garden speaker,,00:00:5e:00:53:75,,,WiFi,Default,1 day ago',
  );
  it('knows what is already on record by its hardware address, and adds the rest', () => {
    const { site: done, plan } = load(site, clients);
    expect(plan.about).toBe('devices');
    expect(plan.problems).toEqual([]);
    expect(plan.summary).toBe('5 new devices and changes to 2 devices');
    expect(named(done, 'Till 1')).toMatchObject({ hostname: 'till-1', kind: 'till', status: 'confirmed' });
    expect(done.devices.filter((d) => d.name === 'iPhone').map((d) => [d.kind, d.mac, d.ip])).toEqual([['mobile', '00:00:5e:00:53:71', '10.20.0.171'], ['mobile', '00:00:5e:00:53:72', '10.20.0.172']]);
    expect(facts(done, 'ESP_4F21')).toEqual({ name: 'ESP_4F21', kind: 'other', status: 'to-confirm', hostname: 'ESP_4F21', mac: '00:00:5e:00:53:73', ip: '10.20.0.173' });
    expect(facts(done, '10.20.0.174')).toMatchObject({ mac: '00:00:5e:00:53:74', ip: '10.20.0.174' });
    expect(named(done, 'Garden speaker').kind).toBe('speaker');
    // The maker has nowhere of its own without a model, so it goes in the notes of what is new.
    expect(named(done, 'iPhone').notes).toBe('Maker: Apple.');
  });
  it('keeps what is on record where the list says something else, and says so', () => {
    const plan = planCsv(site, clients);
    expect(plan.keep).toBe('record');
    expect(plan.differs).toEqual([{ id: `${named(site, 'Till 2').id}:ip`, device: 'Till 2', fact: 'ip', was: '10.20.0.132', now: '10.20.0.199', use: false, row: 3 }]);
    expect(named(load(site, clients).site, 'Till 2').ip).toBe('10.20.0.132');
    expect(named(load(site, clients, { keep: 'sheet' }).site, 'Till 2').ip).toBe('10.20.0.199');
    expect(named(load(site, clients, { flip: [plan.differs[0].id] }).site, 'Till 2').ip).toBe('10.20.0.199');
  });
  it('changes nothing the second time', () => {
    for (const start of [site, empty]) expect(planCsv(load(start, clients).site, clients)).toMatchObject({ ops: [], problems: [] });
  });
  it('never takes an address from a column that is about something else', () => {
    const { site: done, plan } = load(empty, lines(
      'Device,Gateway IP,DNS,AP MAC,Switch IP,Uplink MAC,Subnet',
      'Till 9,10.20.0.1,10.20.0.1,00:00:5e:00:53:0a,10.20.0.2,00:00:5e:00:53:01,255.255.255.0',
      'Till 8,10.20.0.1,10.20.0.1,00:00:5e:00:53:0a,10.20.0.2,00:00:5e:00:53:01,255.255.255.0',
    ));
    expect(plan.problems).toEqual([]);
    expect(facts(done, 'Till 9')).toEqual({ name: 'Till 9', kind: 'till', status: 'to-confirm' });
  });
  it('leaves out an address that is not one, and says which row it was on', () => {
    const { site: done, plan } = load(empty, lines('Name,IP,MAC', 'Kiosk,10.20.0.900,00:00:5e:00:53', 'Door,dhcp,n/a', 'Lamp,10.20.0.5/24,0000.5e00.5344'));
    expect(plan.problems).toEqual([
      { row: 2, message: '10.20.0.900 is not an IP address, so it was left out. The device still goes in.' },
      { row: 2, message: '00:00:5e:00:53 is not a hardware address (MAC), so it was left out. The device still goes in.' },
    ]);
    expect(done.devices.map((d) => [d.name, d.ip, d.mac])).toEqual([['Kiosk', '', ''], ['Door', '', ''], ['Lamp', '10.20.0.5', '00:00:5e:00:53:44']]);
  });
  it('says so when the list has no names', () => {
    const { site: done, plan } = load(empty, lines('IP address,MAC address,Manufacturer', '10.20.0.5,00:00:5e:00:53:41,Sample Works', '10.20.0.6,00:00:5e:00:53:42,'));
    expect(done.devices.map((d) => d.name)).toEqual(['10.20.0.5', '10.20.0.6']);
    expect(plan.remarks).toEqual(['The sheet has no names, so each device goes by its address.']);
    // On a site that has them, the addresses fill in what is known.
    const known = load(site, lines('IP,Serial', '10.20.0.131,T-1', '10.20.0.132,T-2'));
    expect(known.plan.summary).toBe('Changes to 2 devices');
    expect(named(known.site, 'Till 1').serial).toBe('T-1');
  });
  it('reads addresses with no headings over them', () => {
    const { site: done } = load(empty, lines('10.20.0.5,00:00:5e:00:53:41', '10.20.0.6,00:00:5e:00:53:42'));
    expect(done.devices.map((d) => [d.name, d.ip, d.mac])).toEqual([['10.20.0.5', '10.20.0.5', '00:00:5e:00:53:41'], ['10.20.0.6', '10.20.0.6', '00:00:5e:00:53:42']]);
  });
});

describe('what stands under a list', () => {
  const ENDS = ['Total: 2', 'Total 2', 'TOTAL = 2', 'Total (2)', 'Grand total - 2', 'Sub-total: 1,204', 'Total devices: 2', 'Total number of devices: 2', 'Total: 2 devices', 'Total count 2', 'Count: 2', 'Device count: 2', 'Number of items: 2', 'Total power: 1,350 W', 'Total value $4,000.00', 'Overall total: 24 RU'];
  const ALONE = ['2 devices', '(2 rows)', '1,204 records in total', '2 rows affected', 'Page 1 of 3', 'End of report', '*** End of list ***', 'Printed on 24/12/2026 10:31', 'Generated 2026-12-24', 'Exported by Kim', 'Last updated: 24 Dec 2026', 'Showing 1 to 2 of 2 entries'];
  it.each([...ENDS, ...ALONE])('is not a device: %s', (end) => {
    const { site: done, plan } = load(empty, lines('Name,Location,Serial', 'Till 1,Bar,T-1', 'Till 2,Bar,T-2', '', `"${end}",,`));
    expect(plan.problems).toEqual([]);
    expect(done.devices.map((d) => d.name)).toEqual(['Till 1', 'Till 2']);
  });
  it.each(ENDS)('is not one either with something in the other columns: %s', (end) => {
    expect(load(empty, lines('Name,Location,Serial', 'Till 1,Bar,T-1', `"${end}",,$4 000`)).site.devices.map((d) => d.name)).toEqual(['Till 1']);
  });
  it('never takes a real name for one', () => {
    const names = ['Total Tools till', 'Total Tools till 2', 'Total 2 TV', 'Total power', 'Totals board', 'Counter 1', 'Count room camera', 'Page printer', 'End of hall camera', 'Printed label scanner', '2 Till', '48 port switch', 'Showing room TV', 'Exporter 1', 'Unit 2', 'Number 2 till'];
    expect(load(empty, lines('Name,Location', ...names.map((n) => `${n},Bar`))).site.devices.map((d) => d.name)).toEqual(names);
    expect(load(empty, lines('Name,Location', ...names.map((n) => `${n},`))).site.devices.map((d) => d.name)).toEqual(names);
    // A first column that says how big each thing is doesn’t make a total of it.
    expect(load(empty, lines('Size,Name,Location', '24 ports,Switch A,Bar', '48 ports,Switch B,Bar')).site.devices.map((d) => d.name)).toEqual(['Switch A', 'Switch B']);
  });
});

describe('an inventory', () => {
  const inventory = lines(
    'Asset,Type,Make,Model,Serial No.,Assigned to,Location,Status,Purchased,Comments',
    'SBC-0001,Laptop,Lenovo,ThinkPad T14,PF-1,Kim,Office,In use,3/5/2024,',
    'SBC-0002,Laptop,Lenovo,ThinkPad T14,PF-2,Lee,Office,In use,3/5/2024,Cracked corner',
    'SBC-0003,Switch,D-Link,DGS-1210-28,DL-1,,"Server room, on the shelf",Spare,1/2/2023,',
    'SBC-0004,Access Point,Ubiquiti,U6 Pro,U-1,,Office,In use,1/2/2023,',
    'Total,4,,,,,,,,',
  );
  it('reads the kind, the model and who has it, and makes the rooms', () => {
    const { site: done, plan } = load(site, inventory);
    expect(plan).toMatchObject({ about: 'devices', problems: [], differs: [], summary: '4 new devices and 1 new room', remarks: ['The sheet has no names, so each device goes by its asset tag.'] });
    expect(facts(done, 'SBC-0001')).toEqual({ name: 'SBC-0001', kind: 'laptop', status: 'to-confirm', serial: 'PF-1', asset: 'SBC-0001', notes: 'Assigned to: Kim' });
    expect(named(done, 'SBC-0002').notes).toBe('Assigned to: Lee\nCracked corner');
    expect(where(done, 'SBC-0003')).toBe('Server room, on the shelf');
    expect(done.templates[named(done, 'SBC-0003').templateId]).toMatchObject({ maker: 'D-Link', model: 'DGS-1210-28', custom: false });
    expect(done.templates[named(done, 'SBC-0004').templateId]).toMatchObject({ maker: 'Ubiquiti', kind: 'access-point', custom: false });
    expect(done.templates[named(done, 'SBC-0001').templateId]).toMatchObject({ maker: 'Lenovo', model: 'ThinkPad T14', custom: true });
    expect(named(done, 'SBC-0001').place).toMatchObject({ roomId: 'room-office' });
    expect(planCsv(done, inventory)).toMatchObject({ ops: [], differs: [], summary: 'Nothing new. All 4 devices are already in the record' });
  });
  it('finds what is on record under another name by its serial number', () => {
    const { site: done, plan } = load(site, lines('Name,Serial number,Asset tag,Model', 'SW-CORE,SAMPLE-CORE-01,A-1,', 'Something new,SAMPLE-X-01,A-2,'));
    expect(plan.summary).toBe('1 new device and changes to 1 device');
    expect(named(done, 'Core switch').asset).toBe('A-1');
    expect(plan.differs).toMatchObject([{ fact: 'name', was: 'Core switch', now: 'SW-CORE', use: false }]);
  });
  it('gives a device its real model when nobody had said it, without losing a cable', () => {
    const { site: done, plan } = load(site, lines('Name,Make,Model', 'Core switch,D-Link,DGS-1210-52', 'Office switch,Sample Works,Big Blue 24', 'Packaging switch,Ubiquiti,USW-Pro-24-PoE', 'Taproom camera,,Camera'));
    expect(plan.problems).toEqual([]);
    expect(plan.differs).toEqual([]);
    const [core, office, packaging] = ['Core switch', 'Office switch', 'Packaging switch'].map((n) => done.templates[named(done, n).templateId]);
    expect(core).toMatchObject({ maker: 'D-Link', custom: false });
    expect(office).toMatchObject({ maker: 'Sample Works', model: 'Big Blue 24', custom: true });
    expect(packaging).toMatchObject({ maker: 'Ubiquiti', model: 'USW-Pro-24-PoE', custom: false });
    expect(done.cables).toHaveLength(site.cables.length);
    expect(named(done, 'Taproom camera').templateId).toBe('gen-camera');
    // This one numbers its ports another way, so the drawing that the cables fit in stays, under the right name.
    const other = load(site, lines('Name,Make,Model', 'Core switch,Ubiquiti,USW-Pro-48-PoE')).site;
    expect(other.templates[named(other, 'Core switch').templateId]).toMatchObject({ maker: 'Ubiquiti', model: 'USW-Pro-48-PoE', custom: true });
    expect(other.cables).toEqual(site.cables);
  });
  it('reads the words people use for kinds, and guesses from the name when there are none', () => {
    const { site: done } = load(empty, lines('Name,Category', 'A1,NVR', 'A2,WAP', 'A3,UPS', 'A4,Desktop PC', 'A5,Smart TV', 'A6,Gizmo', 'Back office printer,', 'A8,IP camera', 'A9,Wireless access point', 'Reception iPad,', 'B1,Patch panel', 'B2,VoIP phone'));
    expect(done.devices.map((d) => d.kind)).toEqual(['recorder', 'access-point', 'ups', 'computer', 'tv', 'other', 'printer', 'camera', 'access-point', 'mobile', 'patch-panel', 'phone']);
    expect(named(done, 'A6').notes).toBe('Kind: Gizmo.');
  });
  it('takes rows about one thing together, and rows about several things apart', () => {
    const { site: done, plan } = load(empty, lines(
      'Name,MAC,IP,Serial',
      'NAS,00:00:5e:00:53:41,10.20.0.5,', 'NAS,00:00:5e:00:53:41,10.20.0.6,N-1',
      'Printer,,10.20.0.7,P-1', 'Printer,,10.20.0.8,P-2',
      'Old name,00:00:5e:00:53:42,,', 'New name,00:00:5e:00:53:42,,',
    ));
    expect(done.devices.map((d) => [d.name, d.ip, d.serial, d.mac])).toEqual([
      ['NAS', '10.20.0.5', 'N-1', '00:00:5e:00:53:41'], ['Printer', '10.20.0.7', 'P-1', ''], ['Printer', '10.20.0.8', 'P-2', ''], ['Old name', '', '', '00:00:5e:00:53:42'], ['New name', '', '', ''],
    ]);
    expect(plan.problems).toEqual([
      { row: 3, message: 'Row 2 gives this device another IP address, so 10.20.0.6 was left out.' },
      { row: 7, message: 'Row 6 has the same hardware address (MAC) for Old name, so it was left out here. The device still goes in.' },
    ]);
    expect(planCsv(done, lines('Name,MAC,IP,Serial', 'Printer,,10.20.0.8,P-2', 'Printer,,10.20.0.7,P-1'))).toMatchObject({ ops: [], differs: [] });
  });
  it('asks for better names rather than picking one of several', () => {
    const { plan } = load(site, lines('Name,Serial number', 'Cable tidy,CT-9', 'Cable tidy,'));
    expect(plan.ops).toEqual([]);
    expect(plan.problems).toEqual([{ row: 2, message: 'There are 3 devices called Cable tidy, so there is no telling which one this means. Give each its own name first.' }]);
  });
  it('takes a phone with the same everyday name for another phone', () => {
    const one = load(empty, lines('Name,MAC', 'iPhone,00:00:5e:00:53:41', 'Till 1,00:00:5e:00:53:43')).site;
    const { site: done, plan } = load(one, lines('Name,MAC', 'iPhone,00:00:5e:00:53:42', 'Till 1,00:00:5e:00:53:44'));
    // A till with a name of its own is still that till. It may have been replaced.
    expect(plan.differs).toMatchObject([{ device: 'Till 1', fact: 'mac', use: false }]);
    expect(done.devices.map((d) => [d.name, d.mac])).toEqual([['iPhone', '00:00:5e:00:53:41'], ['Till 1', '00:00:5e:00:53:43'], ['iPhone', '00:00:5e:00:53:42']]);
  });
  it('points out a new device with an address that something else has', () => {
    const { plan } = load(site, lines('Name,IP', 'POS terminal by the door,10.20.0.131'));
    expect(plan.summary).toBe('1 new device');
    expect(plan.problems).toEqual([{ row: 2, message: 'Till 1 has the address 10.20.0.131 too. If they are the same thing, give it the same name in both.' }]);
  });
  it('draws as many ports as the kind says, when no model is given', () => {
    const drawn = (text: string) => { const { site: done, plan } = load(empty, text); expect(plan.problems).toEqual([]); return done.devices.map((d) => templateOf(done, d).model); };
    expect(drawn(lines('Name,Kind', 'A,24-port switch', 'B,48 port PoE switch', 'C,24p switch', 'D,Switch (16 ports)', 'E,"Patch panel, 48 way"', 'F,PoE switch', 'G,Switch')))
      .toEqual(['24-port switch', '48-port PoE switch', '24-port switch', '16-port switch', '48-port patch panel', '8-port PoE switch', '8-port switch']);
    // A name can say it too. The kind comes first, and a model before both.
    expect(drawn(lines('Name,Kind,Model', 'Shed 24 port,Switch,', 'Shed 8 port,24-port switch,', 'Old one,24-port switch,48-port switch'))).toEqual(['24-port switch', '24-port switch', '48-port switch']);
    // On a second row about the same thing too.
    expect(drawn(lines('Name,Kind,Serial', 'Shed,,SN-0001', 'Shed,24-port switch,SN-0001'))).toEqual(['24-port switch']);
  });
  it('skips rows that are about nothing', () => {
    const { plan } = load(empty, lines('Name,Type,IP', 'Spare,,', ',Switch,', 'n/a,n/a,n/a', 'Till 1,Till,'));
    expect(plan.summary).toBe('1 new device');
    expect(plan.problems).toEqual([{ row: 3, message: 'This row has no name, address or serial number, so there is no telling what it is.' }]);
  });
});

describe('where a list says things are', () => {
  it('puts something in a rack when the sheet says which unit, and it fits', () => {
    const { site: done, plan } = load(site, lines('Name,Kind,Model,Location', 'New switch,Switch,24-port switch,"Main rack, unit 10"', 'Small box,Router,,Main rack U9', 'Third,Server,,main rack - 8'));
    expect(plan.problems).toEqual([]);
    expect(named(done, 'New switch').place).toMatchObject({ type: 'rack', rackId: 'rack-main', u: 10, offset: 0 });
    expect(named(done, 'Small box').place).toMatchObject({ type: 'rack', u: 9 });
    expect(where(done, 'Third')).toBe('Main rack, unit 8');
  });
  it('reads a rack and a unit from columns of their own', () => {
    const { site: done, plan } = load(site, lines('Rack,U,Device,Model', 'Main rack,10,New switch,48-port switch', 'Main,U9,Another,24-port switch', 'Packaging cabinet,3-4,Big server,', 'Main rack,22,Core switch,'));
    expect(plan).toMatchObject({ problems: [], differs: [], summary: '3 new devices' });
    expect(['New switch', 'Another', 'Big server'].map((n) => where(done, n))).toEqual(['Main rack, unit 10', 'Main rack, unit 9', 'Packaging cabinet, unit 3']);
  });
  it('puts it beside the rack when it does not fit, and says so', () => {
    const { site: done, plan } = load(site, lines('Name,Kind,Place', 'New switch,Switch,"Main rack, unit 22"', 'Tall,Switch,"Main rack, unit 40"', 'Somewhere,Switch,Main rack', 'Another,Switch,Main rack'));
    expect(plan.problems).toEqual([
      { row: 2, message: 'Core switch is already in unit 22 of Main rack, so New switch goes in Comms cupboard for now.' },
      { row: 3, message: 'Tall needs 1 unit, which runs past the top of Main rack, so Tall goes in Comms cupboard for now.' },
    ]);
    expect(plan.remarks).toEqual(['For 2 devices the sheet gives a rack but no unit. They go in the same room as the rack.']);
    expect(['New switch', 'Tall', 'Somewhere'].map((n) => where(done, n))).toEqual(['Comms cupboard, Main rack, unit 22', 'Comms cupboard, Main rack, unit 40', 'Comms cupboard, Main rack']);
    // Reading it again tries again, and changes nothing when it still doesn't fit.
    const text = lines('Name,Kind,Place', 'New switch,Switch,"Main rack, unit 22"');
    expect(planCsv(done, text).ops).toEqual([]);
    const free = applyOps(done, [{ op: 'device.update', id: 'core', patch: { place: { type: 'room', roomId: null, spot: '' } } }]).site;
    expect(where(load(free, text).site, 'New switch')).toBe('Main rack, unit 22');
  });
  it('asks how tall a rack is before it makes one', () => {
    const text = lines('Room,Rack,Unit,Name,Type', 'Server room,A,41,Top switch,Switch', 'Server room,A,40,Second switch,Switch', 'Office,Rack B,2,UPS,UPS');
    const { site: done, plan } = load(site, text);
    expect(plan.racks).toEqual([{ name: 'A', top: 41, devices: 2, units: null }, { name: 'Rack B', top: 2, devices: 1, units: null }]);
    expect(plan.summary).toBe('3 new devices and 1 new room');
    expect(where(done, 'Top switch')).toBe('Server room, A, unit 41');
    const { site: made, plan: asked } = load(site, text, { racks: { A: 42 } });
    expect(asked.racks).toEqual([{ name: 'A', top: 41, devices: 2, units: 42 }, { name: 'Rack B', top: 2, devices: 1, units: null }]); // so that somebody can still change their mind
    expect(asked.summary).toBe('3 new devices, 1 new room and 1 new rack');
    expect(made.racks.at(-1)).toMatchObject({ name: 'A', units: 42, kind: 'floor', roomId: made.rooms.at(-1)?.id, order: 2 });
    expect(where(made, 'Top switch')).toBe('A, unit 41');
    // The ones that came in without it find their unit when the same sheet is read again.
    expect(where(load(done, text, { racks: { A: 42 } }).site, 'Second switch')).toBe('A, unit 40');
  });
  it('knows a building with units from a rack', () => {
    const { site: done, plan } = load(site, lines('Name,Location', 'Camera 9,"Building 3, unit 12"', 'Camera 8,"Brewhouse, unit 4"', 'Camera 7,"Cabinet 2, unit 4"'));
    expect(plan.racks).toEqual([{ name: 'Cabinet 2', top: 4, devices: 1, units: null }]);
    expect(done.devices.slice(-3).map((d) => whereIs(done, d, true))).toEqual(['Building 3, unit 12', 'Brewhouse, unit 4', 'Cabinet 2, unit 4']);
    expect(named(done, 'Camera 8').place).toMatchObject({ roomId: 'room-brewhouse', spot: 'unit 4' });
  });
  it('makes a room only for what sounds like one', () => {
    const { site: done, plan } = load(site, lines('Name,Location', 'Lamp 1,Beer garden', 'Lamp 2,beer garden', 'Lamp 3,"Beer garden, by the gate"', 'Lamp 4,Behind the bar', 'Lamp 5,"TAPROOM, window"', 'Lamp 6,'));
    expect(plan.summary).toBe('6 new devices and 1 new room');
    expect(done.rooms.at(-1)?.name).toBe('Beer garden');
    expect([1, 2, 3, 4, 5, 6].map((n) => where(done, `Lamp ${n}`))).toEqual(['Beer garden', 'Beer garden', 'Beer garden, by the gate', 'Behind the bar', 'Taproom, window', 'Not placed yet']);
    // With a place for nearly everything, they are desks and not rooms.
    const desks = lines('Name,Location', ...Array.from({ length: 20 }, (_, i) => `PC ${i},Bay ${i}`));
    expect(planCsv(site, desks).summary).toBe('20 new devices');
    // Unless the column says that they are.
    expect(planCsv(site, desks.replace('Location', 'Room')).summary).toBe('20 new devices and 20 new rooms');
  });
  it('takes a sheet that says less than the record for the same place', () => {
    const { plan } = load(site, lines('Name,Location', 'Core switch,Comms cupboard', 'Office switch,Main rack', 'Till 1,Taproom', 'Backup storage,"Main rack, unit 12"', 'Till 2,Office'));
    expect(plan.ops).toEqual([]);
    expect(plan.differs.map((d) => [d.device, d.was, d.now, d.use])).toEqual([['Till 2', 'Taproom, Front bar, right', 'Office', false]]);
  });
  it('says more about where something is when the record only has its room', () => {
    const vague = applyOps(site, [{ op: 'device.update', id: named(site, 'Till 1').id, patch: { place: { type: 'room', roomId: 'room-taproom', spot: '' } } }, { op: 'device.update', id: named(site, 'Till 2').id, patch: { place: { type: 'room', roomId: null, spot: '' } } }]).site;
    const { site: done, plan } = load(vague, lines('Name,Room,Desk', 'Till 1,Taproom,Front bar', 'Till 2,Taproom,3'));
    expect(plan.differs).toEqual([]);
    expect(['Till 1', 'Till 2'].map((n) => where(done, n))).toEqual(['Taproom, Front bar', 'Taproom, Desk 3']);
  });
});

describe('a very long list', () => {
  const list = (from: number, to: number): string => lines('Name,Serial', ...Array.from({ length: to - from }, (_, i) => `Box ${from + i},S-${from + i}`));
  it('stops where one change is full, and carries on from there', () => {
    const plan = planCsv(empty, list(0, 6000));
    expect(plan.ops.length).toBeLessThanOrEqual(5000);
    expect(plan.stopsAt).toBeGreaterThan(4900);
  });
  it('stops at as many devices as a site can hold', () => {
    const full = load(empty, list(0, 4000)).site;
    const { site: done, plan } = load(full, list(3990, 5100));
    expect(done.devices).toHaveLength(5000);
    expect(plan.problems).toEqual([{ row: 1012, message: 'A site can hold 5,000 devices at most, so this row and everything after it was left out.' }]);
  });
  it('reads five thousand rows in a moment, even when they all have one name', () => {
    const text = lines('Name,Kind,Serial', ...Array.from({ length: 4900 }, (_, i) => `Camera,Camera,S-${i}`));
    const start = performance.now();
    const { site: done } = load(empty, text);
    expect(planCsv(done, text)).toMatchObject({ ops: [], problems: [], differs: [] });
    expect(performance.now() - start).toBeLessThan(8000);
  });
});
