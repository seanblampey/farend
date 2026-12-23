// Awkward networks, as a console would describe them.
import { describe, expect, it } from 'vitest';
import type { SwitchPort } from '../../shared/schema.ts';
import { exampleMac as mac } from '../../test/sim/snmp-switch.ts';
import type { Client, Gear, GearPort } from './model.ts';
import { viewsOf } from './views.ts';

const socket = (idx: number, p: Partial<GearPort> = {}): GearPort => ({ idx, number: idx, label: '', kind: 'rj45', up: true, enabled: true, speed: 1000, maxSpeed: 1000, poe: 'none', watts: null, errors: 0, heard: [], lldp: null, group: null, ...p });
const gear = (n: number, name: string, p: Partial<Gear> = {}): Gear => ({
  mac: mac(n), own: [mac(n)], ip: `10.20.0.${n}`, name, model: 'USW-Lite-8-PoE', firmware: '', serial: '', online: true, kind: 'switch', ports: Array.from({ length: 8 }, (_, i) => socket(i + 1)), uplink: null, below: [], ...p,
});
const accessPoint = (n: number, name: string, p: Partial<Gear> = {}): Gear => gear(n, name, { model: 'U6-Lite', kind: 'access-point', ports: [socket(1)], ...p });
const into = (parent: number, port: number | null, from: number | null, radio = false): Gear['uplink'] => ({ to: mac(parent), port, from, radio });
const client = (n: number, on: number, port: number | null, p: Partial<Client> = {}): Client => ({ mac: mac(n), ip: `10.20.0.${n}`, name: `Thing ${n}`, maker: '', on: { mac: mac(on), port }, wifi: port === null, wasOnWifi: port === null, network: 'Default', vlan: null, ...p });

function look(gear: Gear[], clients: Client[] = []) {
  const { found, hints } = viewsOf({ gear, clients }, [], '');
  const port = (n: number, idx: number): SwitchPort => found.find((f) => f.mac === mac(n))!.view!.ports.find((p) => p.index === idx)!;
  return { found, hints, port, far: (n: number, idx: number) => { const { neighbour } = port(n, idx); return neighbour && [neighbour.source, neighbour.name, neighbour.port]; } };
}

describe('how UniFi devices are plugged into each other', () => {
  it('claims nothing when two of them share a port, because something plain must be between them', () => {
    const { far, port } = look([gear(1, 'Core'), gear(2, 'Bar', { uplink: into(1, 5, 8) }), accessPoint(3, 'Taproom', { uplink: into(1, 5, 1) })], [client(0x30, 2, 1)]);
    expect(far(1, 5)).toBeNull();
    expect(far(2, 8)).toBeNull();
    expect(port(1, 5).macs.sort()).toEqual([2, 3, 0x30].map(mac)); // but it still knows what is past there
  });

  it('claims nothing when something else is still on the cable to a switch', () => {
    const { far, hints } = look([gear(1, 'Core'), gear(2, 'Bar', { uplink: into(1, 5, 8) })], [client(0x30, 1, 5)]);
    expect([far(1, 5), far(2, 8)]).toEqual([null, null]);
    expect(hints.find((h) => h.mac === mac(0x30))!.because).toBe('The UniFi console says it is on port 5 of Core');
  });

  it('is not put off by a phone that has just left the Wi-Fi, which consoles call wired for a while', () => {
    const taproom = [gear(1, 'Core'), accessPoint(3, 'Taproom', { uplink: into(1, 5, 1) })];
    expect(look(taproom, [client(0x30, 1, 5, { wasOnWifi: true }), client(0x31, 1, 5, { mac: mac(0x31).replace(/^00/, '02') })]).far(1, 5)).toEqual(['unifi', 'Taproom', 'Port 1']);
    // Anything no access point ever heard really is wired, so there is a small switch by the access point.
    const { far, port } = look(taproom, [client(0x30, 1, 5, { wasOnWifi: true }), client(0x32, 1, 5)]);
    expect(far(1, 5)).toBeNull();
    expect(port(1, 5).macs.sort()).toEqual([3, 0x30, 0x32].map(mac));
  });

  it('is not fooled when a small switch passes on what they say about themselves', () => {
    const core = gear(1, 'Core', { ports: [socket(5, { lldp: { mac: mac(2), name: 'Bar', port: 'Port 8' } })] });
    const bar = gear(2, 'Bar', { ports: [socket(8, { lldp: { mac: mac(1), name: 'Core', port: 'Port 5' } })], uplink: into(1, 5, 8) });
    const ends = (clients: Client[]) => { const { far } = look([core, bar], clients); return [far(1, 5), far(2, 8)]; };
    expect(ends([])).toEqual([['unifi', 'Bar', 'Port 8'], ['unifi', 'Core', 'Port 5']]);
    expect(ends([client(0x30, 1, 5)])).toEqual([null, null]);
  });

  it('believes a device that announces itself over what the console worked out', () => {
    const between = socket(5, { lldp: { mac: mac(0x40), name: 'Dock switch', port: 'gi1' } });
    const { far } = look([gear(1, 'Core', { ports: [between] }), gear(2, 'Bar', { uplink: into(1, 5, 8) })]);
    expect(far(1, 5)).toEqual(['lldp', 'Dock switch', 'gi1']);
    expect(far(2, 8)).toBeNull();
    // The same announcement from the device itself is no contradiction.
    const itself = socket(5, { lldp: { mac: mac(2), name: 'Bar', port: 'Port 8' } });
    expect(look([gear(1, 'Core', { ports: [itself] }), gear(2, 'Bar', { uplink: into(1, 5, 8) })]).far(1, 5)).toEqual(['unifi', 'Bar', 'Port 8']);
  });

  it('introduces devices of other makes that announce themselves', () => {
    const lldp = { mac: mac(0x40), name: 'Dock switch', port: 'gi24' };
    const said = (clients: Client[]) => look([gear(1, 'Core', { ports: [socket(1), socket(15, { lldp })] })], clients);
    const alone = said([]);
    expect(alone.hints.filter((h) => h.source === 'lldp')).toEqual([expect.objectContaining({ mac: mac(0x40), ip: '', name: 'Dock switch', because: 'It announces itself to Core on port 15' })]);
    // Many devices announce themselves with one address and talk with the next one along.
    const { hints, port } = said([client(0x41, 1, 15, { name: '' })]);
    expect(hints.filter((h) => h.source === 'lldp').map((h) => h.mac)).toEqual([mac(0x41)]);
    expect(port(1, 15).neighbour).toEqual({ source: 'lldp', name: 'Dock switch', port: 'gi24', mac: mac(0x41), ip: '', about: '' });
    // Its own switches need no introduction.
    const spare = look([gear(1, 'Core', { ports: [socket(1), socket(7, { lldp: { mac: mac(2), name: 'Bar', port: 'Port 7' } })] }), gear(2, 'Bar')]);
    expect(spare.hints.filter((h) => h.source === 'lldp')).toEqual([]);
  });

  it('shares what is heard between ports that work as one', () => {
    const pair = [socket(1), socket(23, { group: 23 }), socket(24, { group: 23 })];
    const { far, port } = look([gear(1, 'Core', { ports: pair }), gear(2, 'Bar', { ports: pair, uplink: into(1, 23, 23) })], [client(0x30, 2, 1)]);
    expect(port(1, 23).macs).toEqual([mac(2), mac(0x30)]);
    expect(port(1, 24).macs).toEqual([mac(2), mac(0x30)]);
    expect([far(1, 23), far(1, 24)]).toEqual([['unifi', 'Bar', 'Port 23'], ['unifi', 'Bar', '']]);
    expect([far(2, 23), far(2, 24)]).toEqual([['unifi', 'Core', 'Port 23'], ['unifi', 'Core', '']]);
  });

  it('uses the other end’s list when a device does not say where it is plugged in', () => {
    const { far } = look([gear(1, 'Core', { below: [{ port: 5, mac: mac(2) }] }), gear(2, 'Bar', { ports: [socket(1, { up: false }), socket(8)] })]);
    expect(far(1, 5)).toEqual(['unifi', 'Bar', 'Port 8']);
    expect(far(2, 8)).toEqual(['unifi', 'Core', 'Port 5']);
  });

  it('says which device but not which port when that is all it knows', () => {
    const { far } = look([gear(1, 'Gateway', { ports: [socket(1), socket(2)] }), gear(2, 'Bar', { uplink: into(1, null, 8) })]);
    expect(far(2, 8)).toEqual(['unifi', 'Gateway', '']);
    expect([far(1, 1), far(1, 2)]).toEqual([null, null]);
  });

  it('ignores ports that are not lit, gear that has gone quiet, and joins by radio', () => {
    const dark = look([gear(1, 'Core', { ports: [socket(5, { up: false })] }), gear(2, 'Bar', { uplink: into(1, 5, 8) })]);
    expect(dark.port(1, 5)).toMatchObject({ macs: [], neighbour: null });
    const quiet = look([gear(1, 'Core'), gear(2, 'Bar', { online: false, uplink: into(1, 5, 8) })]);
    expect(quiet.port(1, 5)).toMatchObject({ macs: [], neighbour: null });
    expect(quiet.found).toHaveLength(1);
    const shed = look([gear(1, 'Core'), accessPoint(3, 'Taproom', { uplink: into(1, 5, 1) }), accessPoint(4, 'Shed', { uplink: into(3, null, null, true) })], [client(0x30, 4, 1), client(0x31, 4, null)]);
    expect(shed.port(1, 5).macs.sort()).toEqual([3, 4, 0x30, 0x31].map(mac));
    expect(shed.port(4, 1)).toMatchObject({ macs: [mac(0x30)], neighbour: null }); // it has something plugged into it, so its port is worth showing
    expect(shed.found.find((f) => f.mac === mac(3))!.view).toBeNull();
  });

  it('claims nothing about two that each reach the network through the other, because that is a plain switch with both on it', () => {
    const [core, bar] = [gear(1, 'Core', { uplink: into(2, 8, 5) }), gear(2, 'Bar', { uplink: into(1, 5, 8) })];
    const both = look([core, bar], [client(0x30, 2, 1)]);
    expect([both.far(1, 5), both.far(2, 8)]).toEqual([null, null]);
    expect([both.port(1, 5).macs, both.port(2, 8).macs]).toEqual([[], []]); // neither is past the other
    const third = look([core, bar, accessPoint(3, 'Taproom', { uplink: into(1, 5, 1) })]);
    expect([third.far(1, 5), third.port(1, 5).macs]).toEqual([null, []]);
    // Nor is anything plugged into the port a switch is itself plugged in by, when somebody else's router is there.
    const router = look([gear(1, 'Core', { uplink: { to: '', port: null, from: 5, radio: false } }), gear(2, 'Bar', { uplink: into(1, 5, 8) })]);
    expect([router.far(1, 5), router.far(2, 8)]).toEqual([null, null]);
  });

  it('does not go round in circles when three each say they are plugged into the next', () => {
    const { port } = look([
      gear(1, 'Core', { uplink: into(2, 5, null) }), gear(2, 'Bar', { uplink: into(3, 5, null) }), gear(3, 'Shed', { uplink: into(1, 5, null) }), gear(4, 'Loft', { uplink: into(2, 7, 8) }),
    ], [client(0x30, 4, 1)]);
    expect([1, 2, 3].map((n) => port(n, 5).macs)).toEqual([[], [], []]);
    expect(port(2, 7).macs.sort()).toEqual([4, 0x30].map(mac)); // which is no reason to doubt the rest
  });

  it('keeps names people gave ports, and tidies the ones the console made up', () => {
    const labels = ['Port 1', 'SFP+ 2', 'wan', 'Till by the door', 'LAN2', ''];
    const { found } = look([gear(1, 'Core', { ports: labels.map((label, i) => socket(i + 1, { label })) })]);
    expect(found[0].view!.ports.map((p) => [p.name, p.alias])).toEqual([['Port 1', ''], ['SFP+ 2', ''], ['WAN', ''], ['Port 4', 'Till by the door'], ['LAN2', ''], ['Port 6', '']]);
  });

  it('leaves the network out when a port has a mixture', () => {
    const { port } = look([gear(1, 'Core')], [client(0x30, 1, 1, { network: 'Tills', vlan: 20 }), client(0x31, 1, 1, { network: 'Staff', vlan: 30 }), client(0x32, 1, 2, { network: '', vlan: 20 }), client(0x33, 1, 3, { network: 'Tills', vlan: 20 })]);
    expect([1, 2, 3, 4].map((i) => port(1, i).vlan)).toEqual(['', 'VLAN 20', 'Tills (20)', '']);
  });
});
