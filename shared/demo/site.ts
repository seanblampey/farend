// The sample site: a made-up brewery. It is what people see before they add their own network,
// and it doubles as the fixture for tests, so every id is fixed.
import { GENERIC } from '../library/generic.ts';
import { internetEnd, makeCable, makeDevice, makeRack, makeSite, placeEnd, portEnd } from '../make.ts';
import type { Cable, CableEnd, Device, DeviceKind, PortNote, Site, Status } from '../schema.ts';
import { JACKETS } from '../words.ts';

export const DEMO_SITE_ID = 'sample-brewery';
export const DEMO_AT = '2026-12-01T01:00:00.000Z';

const color = (name: (typeof JACKETS)[number]['name']): string => JACKETS.find((j) => j.name === name)!.hex;

/** Jacket colours mean something on this site: see the site notes. */
export const DEMO_COLORS = {
  wifi: color('Yellow'), cameras: color('Green'), tills: color('Purple'), desks: color('Blue'), phones: color('Grey'),
  machines: color('Orange'), internet: color('Red'), servers: color('Black'), fibre: color('Aqua'),
};

const ROOMS = {
  comms: 'Comms cupboard', office: 'Office', taproom: 'Taproom', brewhouse: 'Brewhouse',
  cold: 'Cold store', packaging: 'Packaging hall', dock: 'Loading dock', carpark: 'Car park',
} as const;
type RoomKey = keyof typeof ROOMS;

let nextHost = 0;
const mac = (n: number): string => `00:00:5e:00:53:${n.toString(16).padStart(2, '0')}`; // the range set aside for examples

type Extra = Partial<Pick<Device, 'status' | 'flag' | 'notes' | 'serial' | 'firmware' | 'link' | 'watch' | 'hostname'>> & { ports?: Record<string, Partial<PortNote>> };

const kindOf = (templateId: string): DeviceKind => GENERIC.find((t) => t.id === templateId)!.kind;
const notes = (p: Record<string, Partial<PortNote>> = {}): Record<string, PortNote> =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { label: '', vlan: '', note: '', off: false, ...v }]));

function racked(id: string, name: string, templateId: string, rackId: string, u: number, ip = '', x: Extra = {}, offset = 0): Device {
  return makeDevice({
    id, name, templateId, kind: kindOf(templateId), place: { type: 'rack', rackId, u, offset, side: 'front' },
    status: 'confirmed', ip, mac: ip ? mac(++nextHost) : '', ...x, ports: notes(x.ports),
  });
}
function out(id: string, name: string, templateId: string, room: RoomKey, spot: string, ip = '', x: Extra = {}): Device {
  return makeDevice({
    id, name, templateId, kind: kindOf(templateId), place: { type: 'room', roomId: `room-${room}`, spot },
    status: 'confirmed', ip, mac: ip ? mac(++nextHost) : '', ...x, ports: notes(x.ports),
  });
}

function build(): Site {
  nextHost = 0;
  const main = 'rack-main';
  const pack = 'rack-pack';
  const devices: Device[] = [
    racked('panel-a', 'Patch panel A', 'gen-panel-24', main, 24),
    racked('tidy-1', 'Cable tidy', 'gen-tidy-1u', main, 23),
    racked('core', 'Core switch', 'gen-switch-48-poe', main, 22, '10.20.0.2', { watch: true, hostname: 'sbc-core', firmware: '7.1.66', serial: 'SAMPLE-CORE-01', link: 'https://10.20.0.2', ports: { 'lan-24': { note: 'Kept free for the visiting canning crew.' }, 'lan-48': { off: true, note: 'Turned off: old line to the shed.' } } }),
    racked('tidy-2', 'Cable tidy', 'gen-tidy-1u', main, 21),
    racked('panel-b', 'Patch panel B', 'gen-panel-24', main, 20),
    racked('office-switch', 'Office switch', 'gen-switch-24-poe', main, 19, '10.20.0.3', { watch: true, hostname: 'sbc-office' }),
    racked('firewall', 'Firewall', 'gen-firewall-1u', main, 17, '10.20.0.1', { watch: true, hostname: 'sbc-gw', link: 'https://10.20.0.1', notes: 'Fails over to the 4G modem by itself after about 30 seconds.' }),
    racked('shelf-1', 'Shelf', 'gen-shelf-1u', main, 16),
    racked('nbn', 'Fibre box', 'gen-modem-fiber', main, 16, '', { notes: 'Belongs to the internet provider. Do not reset it without calling them first.' }, 34),
    racked('lte', '4G backup modem', 'gen-modem-mobile', main, 16, '192.168.8.1', { status: 'to-confirm' }, 262),
    racked('recorder', 'Camera recorder', 'gen-recorder', main, 14, '10.20.0.20', { watch: true }),
    racked('server', 'Brew server', 'gen-server-1u', main, 13, '10.20.0.10', { watch: true, hostname: 'sbc-vm1', notes: 'Runs the recipe system and the taproom tills.' }),
    racked('storage', 'Backup storage', 'gen-storage-2u', main, 11, '10.20.0.11', { watch: true, hostname: 'sbc-nas' }),
    racked('pdu', 'Power strip', 'gen-pdu-1u', main, 4),
    racked('blank-1', 'Blank panel', 'gen-blank-1u', main, 3),
    racked('ups', 'Battery backup', 'gen-ups-2u', main, 1, '10.20.0.30', { watch: true, notes: 'About 25 minutes at normal load. Batteries due March 2028.' }),

    racked('panel-c', 'Patch panel C', 'gen-panel-24', pack, 9),
    racked('tidy-3', 'Cable tidy', 'gen-tidy-1u', pack, 8),
    racked('pack-switch', 'Packaging switch', 'gen-switch-24-poe', pack, 7, '10.20.0.4', { watch: true, hostname: 'sbc-pack' }),
    racked('pack-ups', 'Packaging battery backup', 'gen-ups-2u', pack, 1, '', { status: 'to-confirm' }),

    out('ap-taproom', 'Taproom access point', 'gen-ap', 'taproom', 'Ceiling, above the bar', '10.20.0.117', { watch: true }),
    out('till-1', 'Till 1', 'gen-till', 'taproom', 'Front bar, left', '10.20.0.131', { watch: true }),
    out('till-2', 'Till 2', 'gen-till', 'taproom', 'Front bar, right', '10.20.0.132', { watch: true }),
    out('till-3', 'Till 3', 'gen-till', 'taproom', 'Beer garden hatch', '10.20.0.133', { watch: true }),
    out('menu-screen', 'Menu screen', 'gen-tv', 'taproom', 'Behind the bar', '10.20.0.140'),
    out('music', 'Music player', 'gen-speaker', 'taproom', 'Cupboard beside the stage', '10.20.0.141'),
    out('cam-taproom', 'Taproom camera', 'gen-camera', 'taproom', 'Above the front door', '10.20.0.201', { watch: true }),

    out('ap-brewhouse', 'Brewhouse access point', 'gen-ap', 'brewhouse', 'North wall, 4 m up', '10.20.0.118', { watch: true }),
    out('tank-control', 'Tank controller', 'gen-controller', 'brewhouse', 'Grey box beside tank 6', '10.20.0.51', { watch: true, notes: 'Talk to the head brewer before unplugging this. It holds fermentation temperatures.' }),
    out('mash-control', 'Mash controller', 'gen-controller', 'brewhouse', 'Under the mash platform', '10.20.0.52', { watch: true }),
    out('cam-brewhouse', 'Brewhouse camera', 'gen-camera', 'brewhouse', 'Above the roller door', '10.20.0.202', { watch: true }),

    out('cam-cold', 'Cold store camera', 'gen-camera', 'cold', 'Back corner', '10.20.0.208', { watch: true }),
    out('sensor-cold', 'Cold store thermometer', 'gen-sensor', 'cold', 'Beside the door, inside', '10.20.0.55', { watch: true }),

    out('cam-dock', 'Dock camera', 'gen-camera', 'dock', 'Over bay 2', '10.20.0.203', { watch: true }),
    out('door-dock', 'Dock door reader', 'gen-door', 'dock', 'Right of the side door', '10.20.0.61', { watch: true }),
    out('cam-carpark', 'Car park camera', 'gen-camera', 'carpark', 'Light pole', '10.20.0.204', { status: 'flagged', flag: 'Drops out when it rains. Check the pole joint.', watch: true }),

    out('ap-office', 'Office access point', 'gen-ap', 'office', 'Ceiling, middle of the room', '10.20.0.119', { watch: true }),
    out('printer', 'Office printer', 'gen-printer', 'office', 'By the kitchenette', '10.20.0.70'),
    out('phone-front', 'Front desk phone', 'gen-phone', 'office', 'Front desk', '10.20.0.81'),
    out('phone-manager', 'Manager’s phone', 'gen-phone', 'office', 'Manager’s desk', '10.20.0.82'),
    out('pc-front', 'Front desk computer', 'gen-computer', 'office', 'Front desk', '10.20.0.91'),
    out('pc-manager', 'Manager’s computer', 'gen-computer', 'office', 'Manager’s desk', '10.20.0.92'),
    out('pc-accounts', 'Accounts computer', 'gen-computer', 'office', 'Window desk', '10.20.0.93'),

    out('ap-packaging', 'Packaging access point', 'gen-ap', 'packaging', 'Truss 3', '10.20.0.120', { watch: true }),
    out('line-control', 'Canning line controller', 'gen-controller', 'packaging', 'Line cabinet', '10.20.0.53', { watch: true }),
    out('label-printer', 'Label printer', 'gen-printer', 'packaging', 'End of the canning line', '10.20.0.71'),
    out('cam-packaging', 'Packaging camera', 'gen-camera', 'packaging', 'Truss 1', '10.20.0.205', { watch: true }),
  ];

  const cables: Cable[] = [];
  type Lead = { color: string; label?: string; status?: Status; flag?: string; notes?: string; watts?: number; speed?: number };
  const cable = (id: string, a: CableEnd, b: CableEnd, p: Partial<Cable>): void => { cables.push(makeCable({ id, a, b, kind: 'cat6', status: 'confirmed', ...p })); };
  /** A patch lead from a switch port to a panel jack, and the fixed cable from the back of that jack out to the device. */
  const run = (sw: string, swPort: number, panel: string, jack: number, device: string | null, lead: Lead, meters = 25, devicePort = 'lan-1'): void => {
    const code = `${panel.slice(-1).toUpperCase()}-${String(jack).padStart(2, '0')}`;
    cable(`lead-${sw}-${swPort}`, portEnd(sw, `lan-${swPort}`), portEnd(panel, `p-${jack}`), {
      color: lead.color, label: code, meters: 0.5, status: lead.status ?? 'confirmed', watts: lead.watts ?? null, speed: lead.speed ?? 1000,
    });
    if (device) cable(`run-${code.toLowerCase()}`, portEnd(panel, `p-${jack}`, 'back'), portEnd(device, devicePort), {
      color: color('Blue'), label: lead.label ?? code, meters, status: lead.status ?? 'confirmed', flag: lead.flag ?? '', notes: lead.notes ?? '',
    });
  };
  const c = DEMO_COLORS;

  run('core', 1, 'panel-a', 1, 'till-1', { color: c.tills }, 22);
  run('core', 2, 'panel-a', 2, 'till-2', { color: c.tills }, 24);
  run('core', 3, 'panel-a', 3, 'till-3', { color: c.tills, notes: 'Runs outside in conduit for the last 6 m.' }, 41);
  run('core', 5, 'panel-a', 5, 'menu-screen', { color: c.desks }, 23);
  run('core', 6, 'panel-a', 6, 'music', { color: c.desks }, 30);
  run('core', 9, 'panel-a', 9, 'cam-taproom', { color: c.cameras, watts: 5.2, speed: 100 }, 28);
  run('core', 10, 'panel-a', 10, 'cam-brewhouse', { color: c.cameras, watts: 5.6, speed: 100 }, 46);
  run('core', 11, 'panel-a', 11, 'cam-cold', { color: c.cameras, watts: 6.1, speed: 100 }, 52);
  run('core', 12, 'panel-a', 12, 'cam-dock', { color: c.cameras, watts: 5.4, speed: 100 }, 61);
  run('core', 13, 'panel-a', 13, 'cam-carpark', { color: c.cameras, watts: 5.9, speed: 100, status: 'flagged', flag: 'Joint in the light pole lets water in.' }, 88);
  run('core', 14, 'panel-a', 14, 'door-dock', { color: c.machines, watts: 3.1, speed: 100 }, 58);
  run('core', 17, 'panel-a', 17, 'ap-taproom', { color: c.wifi, watts: 11.4 }, 26);
  run('core', 18, 'panel-a', 18, 'ap-brewhouse', { color: c.wifi, watts: 10.8 }, 44);
  run('core', 21, 'panel-a', 21, 'tank-control', { color: c.machines, speed: 100 }, 49);
  run('core', 22, 'panel-a', 22, 'mash-control', { color: c.machines, speed: 100, status: 'to-confirm' }, 47);
  run('core', 23, 'panel-a', 23, 'sensor-cold', { color: c.machines, watts: 2.2, speed: 100 }, 53);

  run('office-switch', 1, 'panel-b', 1, 'phone-front', { color: c.phones, watts: 3.8 }, 14);
  run('office-switch', 2, 'panel-b', 2, 'phone-manager', { color: c.phones, watts: 3.7 }, 18);
  run('office-switch', 5, 'panel-b', 5, 'pc-accounts', { color: c.desks }, 19);
  run('office-switch', 6, 'panel-b', 6, 'printer', { color: c.phones }, 12);
  run('office-switch', 9, 'panel-b', 9, 'ap-office', { color: c.wifi, watts: 9.9 }, 15);
  run('office-switch', 11, 'panel-b', 11, null, { color: c.desks, status: 'to-confirm' });
  // The computers on two desks plug in through the phone.
  cable('desk-front', portEnd('phone-front', 'pc-1'), portEnd('pc-front', 'lan-1'), { color: c.desks, meters: 1.5 });
  cable('desk-manager', portEnd('phone-manager', 'pc-1'), portEnd('pc-manager', 'lan-1'), { color: c.desks, meters: 1.5 });

  run('pack-switch', 1, 'panel-c', 1, 'ap-packaging', { color: c.wifi, watts: 10.2 }, 20);
  run('pack-switch', 3, 'panel-c', 3, 'line-control', { color: c.machines, speed: 100 }, 17);
  run('pack-switch', 4, 'panel-c', 4, 'label-printer', { color: c.phones }, 21);
  run('pack-switch', 7, 'panel-c', 7, 'cam-packaging', { color: c.cameras, watts: 5.5, speed: 100 }, 24);

  cable('uplink-pack', portEnd('core', 'sfp-1'), portEnd('pack-switch', 'sfp-1'), { kind: 'fiber-single', color: c.fibre, label: 'FIBRE 1', meters: 85, speed: 10_000 });
  cable('uplink-office', portEnd('core', 'sfp-2'), portEnd('office-switch', 'sfp-1'), { kind: 'dac', color: c.servers, label: 'OFFICE UPLINK', meters: 1, speed: 10_000 });
  cable('core-firewall', portEnd('core', 'lan-47'), portEnd('firewall', 'lan-1'), { color: c.internet, label: 'FW LAN 1', meters: 1, speed: 1000 });
  cable('firewall-nbn', portEnd('firewall', 'wan-1'), portEnd('nbn', 'data-1'), { color: c.internet, label: 'WAN 1', meters: 0.5, speed: 1000 });
  cable('firewall-lte', portEnd('firewall', 'wan-2'), portEnd('lte', 'lan-1'), { color: c.internet, label: 'WAN 2', meters: 0.5, speed: 1000, status: 'to-confirm' });
  cable('nbn-street', portEnd('nbn', 'fiber-1'), internetEnd('Fibre to the premises, 250/100'), { kind: 'fiber-single', color: color('Yellow'), label: 'STREET FIBRE', meters: 40 });
  cable('lte-aerial', portEnd('lte', 'ant-1'), internetEnd('4G backup'), { kind: 'coax', color: c.servers, label: 'AERIAL', meters: 12, status: 'to-confirm' });

  cable('server-1', portEnd('core', 'lan-41'), portEnd('server', 'nic-1'), { color: c.servers, label: 'VM1 NIC 1', meters: 2, speed: 1000 });
  cable('server-2', portEnd('core', 'lan-42'), portEnd('server', 'nic-2'), { color: c.servers, label: 'VM1 NIC 2', meters: 2, speed: 1000 });
  cable('storage-1', portEnd('core', 'lan-43'), portEnd('storage', 'lan-1'), { color: c.servers, label: 'NAS LAN 1', meters: 2, speed: 1000 });
  cable('recorder-1', portEnd('core', 'lan-45'), portEnd('recorder', 'lan-1'), { color: c.cameras, label: 'RECORDER', meters: 2, speed: 1000 });
  cable('ups-1', portEnd('core', 'lan-46'), portEnd('ups', 'net-1'), { color: c.phones, label: 'UPS', meters: 3, speed: 100 });

  /** Everything that matters is on the battery, and the server has a second supply straight from the wall. */
  const power = (id: string, from: CableEnd, to: CableEnd, label: string, meters: number, p: Partial<Cable> = {}): void => cable(`power-${id}`, from, to, { kind: 'power', color: c.servers, label, meters, ...p });
  const strip = (outlet: number, device: string, inlet: string, label: string, p: Partial<Cable> = {}): void => power(device, portEnd('pdu', `out-${outlet}`), portEnd(device, inlet), label, 1.5, p);
  power('ups', portEnd('ups', 'in-1'), placeEnd('Wall socket 1, behind the rack'), 'UPS IN', 2);
  power('1', portEnd('ups', 'out-1'), portEnd('pdu', 'in-1'), 'UPS TO STRIP', 1.5);
  strip(1, 'core', 'in-1', 'CORE POWER');
  strip(2, 'office-switch', 'in-1', 'OFFICE POWER');
  strip(3, 'firewall', 'in-1', 'FW POWER');
  strip(4, 'nbn', 'dc-1', 'NBN POWER');
  strip(5, 'lte', 'dc-1', '4G POWER', { status: 'to-confirm' });
  strip(6, 'recorder', 'in-1', 'CCTV POWER');
  strip(7, 'storage', 'psu-1', 'NAS POWER');
  power('server-1', portEnd('ups', 'out-2'), portEnd('server', 'psu-1'), 'VM1 POWER 1', 1.5);
  power('server-2', portEnd('server', 'psu-2'), placeEnd('Wall socket 2, behind the rack'), 'VM1 POWER 2', 2);
  power('pack-ups', portEnd('pack-ups', 'in-1'), placeEnd('Wall socket beside the cabinet'), 'PACK UPS IN', 2, { status: 'to-confirm' });
  power('pack-switch', portEnd('pack-ups', 'out-1'), portEnd('pack-switch', 'in-1'), 'PACK POWER', 1, { status: 'to-confirm' });

  const used = new Set(devices.map((d) => d.templateId));
  return makeSite({
    id: DEMO_SITE_ID, name: 'Saltbush Brewing', code: 'SBC', address: 'Quandong Road (a made-up place)', createdAt: DEMO_AT, updatedAt: DEMO_AT, version: 1,
    notes: 'Lead colours: yellow is Wi-Fi, green is cameras, purple is tills, blue is screens and desks, grey is phones and printers, orange is machines and doors, red is the internet side, black is servers and power.\n\nThe comms cupboard key is on the hook behind the taproom bar.',
    rooms: (Object.keys(ROOMS) as RoomKey[]).map((k) => ({ id: `room-${k}`, name: ROOMS[k] })),
    racks: [
      makeRack({ id: main, name: 'Main rack', roomId: 'room-comms', kind: 'floor', units: 24, depth: 800, order: 0 }),
      makeRack({ id: pack, name: 'Packaging cabinet', roomId: 'room-packaging', kind: 'wall', units: 9, depth: 450, order: 1 }),
    ],
    templates: Object.fromEntries(GENERIC.filter((t) => used.has(t.id)).map((t) => [t.id, t])),
    devices, cables,
  });
}

/** A fresh copy of the sample site. */
export const demoSite = (): Site => build();
