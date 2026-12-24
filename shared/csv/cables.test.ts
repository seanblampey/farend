import { describe, expect, it } from 'vitest';
import { cablesToCsv, planCsv, sheetLayout } from '../csv.ts';
import { demoSite } from '../demo/site.ts';
import { portsOf } from '../faceplate.ts';
import { templateOf } from '../lookup.ts';
import { internetEnd, makeCable, makeRoom, placeEnd, portEnd } from '../make.ts';
import { applyOps } from '../ops.ts';
import { empty, lines, load, named, plainCables, wired } from './test-kit.ts';

const site = demoSite();
/** Before anybody wrote down where the power comes from. */
const unpowered = { ...site, cables: site.cables.filter((c) => c.kind !== 'power') };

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
    expect(again.plan.summary).toBe('80 cables');
    expect(plainCables(again.site)).toEqual(plainCables(rich));
    expect(named(again.site, 'Core switch').ports['lan-1'].vlan).toBe('Tills 30');
    // Into the site it came from: everything is already there.
    expect(planCsv(rich, text)).toMatchObject({ ops: [], summary: 'Nothing new. All 80 cables are already in the record', problems: [] });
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
    expect(wired(s)[2]).toBe('SW1 port 24 to Office AP');
  });
  it('takes headings in any order and any sensible wording, whatever separates the cells', () => {
    const want = ['Core port 7 to Printer'];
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
    expect(s.cables.map((c) => [c.color, c.meters])).toEqual([['#2bb3b8', 0.5], [null, 3.05]]);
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
    // The colour is the lead's, and says nothing about the wiring behind the panel. What is written down is about the far end, unless there isn't one.
    expect(s.cables.map((c) => [c.label, c.color, c.notes])).toEqual([
      ['L-1', '#f5b80c', ''], ['L-1', null, 'Front desk'], ['L-2', '#f5b80c', ''], ['L-2', null, ''],
      ['L-3', null, 'Not patched in'], ['L-4', '#c8322b', 'Nobody knows where this goes'], ['L-6', null, ''],
    ]);
    expect(planCsv(s, text).ops).toEqual([]); // the same file again changes nothing
  });
  it('reads a schedule that names the switch, the panel and the thing on the end, in any order', () => {
    const want = ['PP1 port 1 back to Phone 1 port LAN', 'PP1 port 2 back to Desk by the window', 'SW1 port 1 to PP1 port 1', 'SW1 port 2 to PP1 port 2', 'SW1 port 3 to Printer'];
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
    for (const room of ['Taproom,', 'TAP ROOM,3']) expect(planCsv(site, schedule(room)), room).toMatchObject({ ops: [], problems: [], summary: 'Nothing new. All 2 cables are already in the record' });
    // The rack counts as being in its room.
    expect(planCsv(site, 'Switch,Port,Room\nCore switch,47,Comms cupboard')).toMatchObject({ ops: [], problems: [] });
    // Another room is news. So is a room that only starts the same.
    for (const room of ['Office,', 'Tap,']) expect(planCsv(site, schedule(room)).problems, room).toEqual([{ row: 2, message: 'Patch panel A port 17 already has a cable in it, going to Taproom access point.' }]);
    // The panel being in that room doesn't make the far end be there.
    const { site: near } = load(empty, 'From device,From port,From place,To device,To place\nPanel,3 back,Store,Telly,Bar');
    expect(planCsv(near, 'Patch panel,Port,To place\nPanel,3,Store')).toMatchObject({ ops: [], problems: [{ row: 2, message: 'Panel port 3 already has a cable in it, going to Telly.' }] });
    expect(planCsv(near, 'Patch panel,Port,To place\nPanel,3,Bar')).toMatchObject({ ops: [], problems: [] });
  });
  it('picks the right side of a patch panel', () => {
    const { site: s, plan } = load(empty, lines(
      'Device,Port,Connected to,Port', 'Patch panel A,1,Till 1,', 'Core switch,1,Patch panel A,1', 'Core switch,2,Patch panel A,2', 'Patch panel A,2,Wall jack by the door,',
      'Patch panel A,3,Patch panel B,3', 'Core switch,3,Patch panel A,3 front', 'Patch panel B,3,Reception PC,', 'Patch panel A,1,Core switch,9',
    ));
    expect(wired(s)).toEqual([
      'Core switch port 1 to Patch panel A port 1', 'Core switch port 2 to Patch panel A port 2', 'Core switch port 3 to Patch panel A port 3',
      'Patch panel A port 1 back to Till 1', 'Patch panel A port 2 back to Wall jack by the door', 'Patch panel A port 3 back to Patch panel B port 3 back', 'Patch panel B port 3 to Reception PC',
    ]);
    expect(plan.problems).toEqual([{ row: 9, message: 'Patch panel A port 1 is already used by rows 2 and 3.' }]);
    // Two far ends on one panel port is a slip in the sheet, unless it says there is one on each side.
    const twice = load(empty, lines('Panel,Port,Device,Room', 'PP1,3,Bar camera,', 'PP1,3,Store camera,', 'PP1,4,,Bar', 'PP1,4,,Store', 'PP1,5 back,Shed camera,', 'PP1,5 front,Yard camera,', 'PP1,3,SW1 port 3,'));
    expect(twice.plan.problems).toEqual([{ row: 3, message: 'PP1 port 3 is already used by row 2.' }, { row: 5, message: 'PP1 port 4 is already used by row 4.' }]);
    expect(wired(twice.site)).toEqual(['PP1 port 3 back to Bar camera', 'PP1 port 3 to SW1 port 3', 'PP1 port 4 back to Bar', 'PP1 port 5 back to Shed camera', 'PP1 port 5 to Yard camera']);
    expect(planCsv(empty, 'Patch panel,Port,Far end,Far port\nPP1,1,PP1,1 back').problems).toEqual([{ row: 2, message: 'Both ends of this row are the same port.' }]);
  });
  it('fills in the device name where a merged cell left it blank', () => {
    const { site: s, plan } = load(empty, 'Switch,Port,Device\nSW1,1,Till 1\n,2,Till 2\n,3,Till 3\nSW2,1,Till 4\n,2,Till 5');
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toEqual(['SW1 port 1 to Till 1', 'SW1 port 2 to Till 2', 'SW1 port 3 to Till 3', 'SW2 port 1 to Till 4', 'SW2 port 2 to Till 5']);
    expect(wired(load(empty, 'Switch,Port,Patch panel,Panel port\nSW1,1,PP1,1\n,2,,2\n,3,,3').site)).toEqual(['SW1 port 1 to PP1 port 1', 'SW1 port 2 to PP1 port 2', 'SW1 port 3 to PP1 port 3']);
  });
  it('gives new gear enough ports for the highest one mentioned', () => {
    const { site: s, plan } = load(empty, lines('Device,Port,Far end', 'SW1,48,Till 1', 'SW2,5,Till 2', 'PP-A,40,Till 3', 'PP-B,2,Till 4', 'Mystery box,30,Till 5', 'SW3,26,Till 6', 'SW3,1,Till 7'));
    expect(plan.problems).toEqual([]);
    expect(wired(s)).toContain('SW3 port SFP 2 to Till 6'); // a 24-port switch with two slots, not a 48-port one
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
    expect(wired(s)).toEqual(['SW1 port 2 to Server port eth0', 'SW1 port 3 to Server port eth1', 'SW1 port 4 to PP1 port PP1-07', 'SW1 port 5 to Till', 'SW1 port Uplink to Mystery box port WAN']);
    expect(Object.keys(named(s, 'PP1').ports)).toEqual(['p-7']);
    expect(Object.entries(named(s, 'Server').ports).map(([id, n]) => [id, n.label])).toEqual([['nic-1', 'eth0'], ['nic-2', 'eth1']]);
    const nought = load(empty, ['Switch,Port,Device', ...Array.from({ length: 48 }, (_, i) => `SW9,ge-0/0/${i},Till ${i}`)].join('\n')); // some makers count from nought
    expect(nought.plan.problems).toEqual([]);
    expect(nought.site.cables.map((c) => c.a.type === 'port' && c.a.portId)).toEqual(Array.from({ length: 48 }, (_, i) => `lan-${i + 1}`));
    expect(planCsv(s, text).ops).toEqual([]);
    expect(planCsv(s, cablesToCsv(s)).ops).toEqual([]);
    expect(planCsv(s, 'Device,Port,Far end,Far port\nSW1,1,Server,Uplink').problems).toEqual([{ row: 2, message: 'Server does not have a port called Uplink.' }]);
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
    expect(s.cables.map((c) => c.kind)).toEqual(['power', 'power', 'power', 'unknown']);
    expect(wired(s)).toEqual(['Battery backup outlet 1 to PDU left', 'Core switch port 1 to Server port NIC 1', 'PDU left outlet 3 to Server Power 1', 'PDU left outlet 4 to Server Power 2']);
    expect(plan.problems).toEqual([{ row: 6, message: 'Core switch port 2 can’t be joined to PDU left port 5. One of those is for power and the other isn’t.' }]);
    const outlets = load(empty, 'Device,Port,Far end,Far port\nPDU,Outlet 3,Server,PSU 2\nPDU,Socket 4,Server,\nSwitch,1,Server,Port 1').site;
    expect(wired(outlets)).toEqual(['PDU outlet 3 to Server Power 2', 'PDU outlet 4 to Server Power 1', 'Switch port 1 to Server port NIC 1']);
  });
  it.each(['Power', 'PSU', 'Mains', 'AC in', 'Power supply', 'Input'])('takes “%s” for either power supply of something that has two', (port) => {
    // The Brew server in the sample has a Power 1 and a Power 2.
    const { site: s, plan } = load(unpowered, lines('Device,Port,Far end,Far port,Type', ...[3, 4, 5].map((n) => `Packaging battery backup,${n},Brew server,${port},Power`)));
    expect(wired(s).filter((w) => w.endsWith(' to Brew server Power 1') || w.endsWith(' to Brew server Power 2'))).toEqual(['Packaging battery backup outlet 3 to Brew server Power 1', 'Packaging battery backup outlet 4 to Brew server Power 2']);
    expect(plan.problems).toEqual([{ row: 4, message: 'Everything on Brew server that this could plug into is already used by rows 2 and 3.' }]);
    // The same for something new, and it isn't taken for the name of a network port.
    const fresh = load(empty, lines('Device,Port,Far end,Far port,Type', ...[3, 4].map((n) => `UPS,${n},Server,${port},Power`))).site;
    expect(wired(fresh)).toEqual(['UPS outlet 3 to Server Power 1', 'UPS outlet 4 to Server Power 2']);
    expect(named(fresh, 'Server').ports).toEqual({});
  });
  it('plugs in a phone or a tablet, which has to be on an adapter', () => {
    const { site: s, plan } = load(empty, lines('Switch,Port,Device', 'SW1,1,iPhone dock', 'SW1,2,Taproom iPad'));
    expect(plan.problems).toEqual([]);
    expect(s.devices.slice(1).map((d) => d.kind)).toEqual(['mobile', 'mobile']);
    expect(s.cables).toHaveLength(2);
  });
  it('says so when the drawing of something has no power socket', () => {
    const { plan } = load(unpowered, 'Device,Port,Far end,Type\nPower strip,3,Taproom access point,Power\nPower strip,4,Brew server,Power');
    expect(plan.problems).toEqual([{ row: 2, message: 'Taproom access point is drawn without anywhere to plug in power.' }]);
    expect(plan.summary).toBe('1 cable');
  });
  it('makes up neither a type nor a colour when the sheet does not say', () => {
    const { site: s, plan } = load(site, 'Device,Port,Far end,Far port,Colour\nCore switch,SFP+ 3,Office switch,SFP+ 2,\nCore switch,SFP+ 4,Packaging switch,SFP+ 2,Purple\nCore switch,30,Backup storage,LAN 2,');
    expect(plan.problems).toEqual([]);
    expect(s.cables.slice(-3).map((c) => [c.kind, c.color])).toEqual([['unknown', null], ['unknown', '#7a4fbf'], ['unknown', null]]);
    // Only one sort of lead goes into a power outlet, but it can still be any colour.
    expect(load(empty, 'Device,Port,Far end,Far port\nPDU,Outlet 3,Server,PSU 2').site.cables[0]).toMatchObject({ kind: 'power', color: null });
  });
  it('keeps what is on record when the sheet does not say', () => {
    const { site: s } = load(site, 'Device,Port,Far end,Far port,Type,Colour,Length\nCore switch,17,Patch panel A,17,,,0.75');
    expect(s.cables.find((c) => c.id === 'lead-core-17')).toMatchObject({ kind: 'cat6', color: '#f5b80c', meters: 0.75 });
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
  it('knows one address in two spellings', () => {
    const six = applyOps(site, [{ op: 'device.update', id: 'server', patch: { ip: '2001:db8::1' } }]).site;
    expect(planCsv(six, 'Switch,Port,Device,IP\nCore switch,30,Brew server,2001:DB8:0:0::1').problems).toEqual([]);
    expect(planCsv(six, 'Switch,Port,Device,IP\nCore switch,30,Brew server,2001:db8::2').problems).toMatchObject([{ message: 'Brew server already has an IP address, 2001:db8::1, so 2001:db8::2 was left out. The cable is still added.' }]);
  });
  it('knows where the building’s own network stops', () => {
    const { site: s } = load(empty, lines('Device,Port,Far end,Room', 'Firewall,WAN 1,ISP,', 'Router,WAN,the internet,', 'Modem,Line,Internet connection,Pit in the street', 'Firewall,WAN 2,ISP router,'));
    expect(s.cables.map((c) => c.b)).toMatchObject([{ type: 'internet', text: 'ISP' }, { type: 'internet', text: 'Internet' }, { type: 'internet', text: 'Pit in the street' }, { type: 'port' }]);
    expect(named(s, 'ISP router').kind).toBe('router');
    // Something on record with that name is what a sheet means by it.
    const box = load(empty, 'Device,Port,Far end,Far port\nFirewall,WAN 1,ISP,LAN').site;
    expect(load(box, 'Device,Port,Far end\nFirewall,WAN 2,ISP').site.cables.at(-1)?.b.type).toBe('port');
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
    expect(said('')).toEqual({ row: 1, message: 'There is nothing in this sheet.' });
    expect(said('Colour,Size\nred,big').message).toMatch(/^Farend can’t tell which columns/);
    expect(said('From device,From port,To device\n').message).toMatch(/no rows under the headings/);
    expect(['', 'Colour,Size\nred,big', 'From device,From port,To device\n', cablesToCsv(site)].map((text) => planCsv(site, text).stuck)).toEqual(['empty', 'columns', 'rows', null]);
    expect(planCsv(site, 'Device,Port,Far end\nCore switch,30,Kiosk\nCore switch,31,"Till 9\nCore switch,32,Till 8').problems.at(-1)).toEqual({ row: 3, message: 'A quote mark on this row is never closed, so nothing after it could be read.' });
  });
  it('stays within what one change can carry, and picks up where it left off', () => {
    const many = ['Device,Port,Far end', ...Array.from({ length: 2600 }, (_, i) => `SW${Math.floor(i / 48)},${(i % 48) + 1},Till ${i}`)].join('\n');
    const one = load(empty, many);
    expect(one.plan.ops.length).toBeLessThanOrEqual(5000);
    expect(one.plan.problems).toEqual([]); // that is no fault of the sheet's
    expect(one.plan.stopsAt).toBeGreaterThan(2000);
    const two = load(one.site, many);
    expect(two.plan).toMatchObject({ problems: [], stopsAt: null });
    expect(two.site.cables.length).toBe(2600);
  });
});
