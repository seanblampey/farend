// Everyday equipment without a brand, so any site can be drawn even when the exact model isn't in the library.
import { RACK_UNIT, makeGroup, makeTemplate } from '../make.ts';
import type { Template } from '../schema.ts';
import { mains as inlet, plugPack } from './parts.ts';

const sfp = (count: number, prefix = 'SFP+ ', speed = 10_000) => makeGroup({ id: 'sfp', kind: 'sfp', count, prefix, speed, role: 'uplink' });
const one = (id: string, label: string, p = {}) => makeGroup({ id, kind: 'rj45', count: 1, labels: [label], ...p });
/** Things powered through their network lead have neither of these. */
const [mains, pack] = [inlet(), plugPack()];

const rack = (id: string, model: string, kind: Template['kind'], p: Partial<Template> = {}): Template => makeTemplate({ id, maker: '', model, kind, ...p });
const small = (id: string, model: string, kind: Template['kind'], size: [number, number, number], p: Partial<Template> = {}): Template =>
  makeTemplate({ id, maker: '', model, kind, form: 'desktop', width: size[0], height: size[1], depth: size[2], ...p });

export const GENERIC: Template[] = [
  /* switches */
  rack('gen-switch-48-poe', '48-port PoE switch', 'switch', { finish: 'silver', depth: 330, groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 48, rows: 2, block: 12, poe: 'at' }), sfp(4), mains] }),
  rack('gen-switch-48', '48-port switch', 'switch', { finish: 'graphite', depth: 260, groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 48, rows: 2, block: 12 }), sfp(4), mains] }),
  rack('gen-switch-24-poe', '24-port PoE switch', 'switch', { finish: 'graphite', depth: 260, groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 24, rows: 2, block: 6, poe: 'at' }), sfp(4), mains] }),
  rack('gen-switch-24', '24-port switch', 'switch', { finish: 'graphite', depth: 200, groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 24, rows: 2, block: 6 }), sfp(4, 'SFP ', 1000), mains] }),
  rack('gen-switch-16', '16-port switch', 'switch', { finish: 'graphite', depth: 180, groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 16, rows: 2, block: 4 }), mains] }),
  small('gen-switch-8-poe', '8-port PoE switch', 'switch', [212, 34, 118], { finish: 'white', groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 8, poe: 'at' }), makeGroup({ id: 'up', kind: 'rj45', count: 1, labels: ['Uplink'], role: 'uplink' }), pack] }),
  small('gen-switch-8', '8-port switch', 'switch', [158, 27, 101], { finish: 'black', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 8 }), pack] }),
  small('gen-switch-5', '5-port switch', 'switch', [100, 26, 98], { finish: 'black', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 5 }), pack] }),

  /* patch panels */
  rack('gen-panel-24', '24-port patch panel', 'patch-panel', { depth: 100, groups: [makeGroup({ id: 'p', kind: 'rj45', count: 24, order: 'across', block: 6 })] }),
  rack('gen-panel-48', '48-port patch panel', 'patch-panel', { units: 2, height: 2 * RACK_UNIT - 0.8, depth: 100, groups: [
    makeGroup({ id: 'p', kind: 'rj45', count: 48, rows: 2, order: 'across', block: 6 })] }),
  rack('gen-panel-12', '12-port patch panel, 10-inch', 'patch-panel', { width: 254, depth: 80, groups: [makeGroup({ id: 'p', kind: 'rj45', count: 12, order: 'across', block: 6 })] }),
  rack('gen-panel-fiber', '12-port fibre panel', 'patch-panel', { depth: 200, groups: [makeGroup({ id: 'p', kind: 'fiber', count: 12, order: 'across', block: 6 })] }),

  /* where the internet comes in, and what guards it */
  rack('gen-firewall-1u', 'Rack firewall', 'firewall', { finish: 'red', depth: 220, groups: [
    makeGroup({ id: 'wan', kind: 'rj45', count: 2, prefix: 'WAN ', role: 'wan' }),
    makeGroup({ id: 'lan', kind: 'rj45', count: 6, prefix: 'LAN ' }), sfp(2), mains] }),
  small('gen-firewall', 'Small firewall', 'firewall', [212, 42, 158], { finish: 'red', groups: [
    makeGroup({ id: 'wan', kind: 'rj45', count: 1, labels: ['WAN'], role: 'wan' }), makeGroup({ id: 'lan', kind: 'rj45', count: 4 }), pack] }),
  small('gen-router', 'Router', 'router', [180, 34, 124], { finish: 'white', groups: [
    makeGroup({ id: 'wan', kind: 'rj45', count: 1, labels: ['WAN'], role: 'wan' }), makeGroup({ id: 'lan', kind: 'rj45', count: 4, prefix: 'LAN ' }), pack] }),
  small('gen-modem-fiber', 'Fibre box', 'modem', [186, 38, 132], { finish: 'white', groups: [
    makeGroup({ id: 'fiber', kind: 'fiber', count: 1, labels: ['Fibre'], role: 'wan', speed: 1000 }),
    makeGroup({ id: 'data', kind: 'rj45', count: 4, prefix: 'Data ' }), pack] }),
  small('gen-modem-cable', 'Cable modem', 'modem', [140, 40, 130], { finish: 'black', groups: [
    makeGroup({ id: 'coax', kind: 'coax', count: 1, labels: ['Cable'], role: 'wan' }), one('lan', 'LAN'), pack] }),
  small('gen-modem-mobile', '4G or 5G modem', 'modem', [118, 32, 96], { finish: 'black', groups: [
    makeGroup({ id: 'ant', kind: 'coax', count: 1, labels: ['Aerial'], role: 'wan' }), one('lan', 'LAN', { speed: null }), pack] }),

  /* servers, storage, power */
  rack('gen-server-1u', 'Server', 'server', { finish: 'black', depth: 680, groups: [
    makeGroup({ id: 'usb', kind: 'usb', count: 2, labels: ['USB 1', 'USB 2'] }),
    makeGroup({ id: 'nic', kind: 'rj45', count: 4, prefix: 'NIC ', face: 'rear' }), one('mgmt', 'Remote', { face: 'rear', role: 'management' }),
    makeGroup({ id: 'psu', kind: 'inlet', count: 2, prefix: 'Power ', face: 'rear' })] }),
  rack('gen-server-2u', 'Server, 2 units', 'server', { finish: 'black', units: 2, height: 2 * RACK_UNIT - 0.8, depth: 700, groups: [
    makeGroup({ id: 'nic', kind: 'rj45', count: 4, prefix: 'NIC ', face: 'rear' }), one('mgmt', 'Remote', { face: 'rear', role: 'management' }),
    makeGroup({ id: 'psu', kind: 'inlet', count: 2, prefix: 'Power ', face: 'rear' })] }),
  small('gen-server-tower', 'Server, tower', 'server', [175, 360, 450], { finish: 'black', groups: [
    makeGroup({ id: 'psu', kind: 'inlet', count: 1, labels: ['Power'], face: 'rear', y: 34 }),
    makeGroup({ id: 'nic', kind: 'rj45', count: 2, prefix: 'NIC ', face: 'rear', y: 118 }), one('mgmt', 'Remote', { face: 'rear', role: 'management', y: 118 })] }),
  rack('gen-storage-2u', 'Network storage', 'storage', { finish: 'black', units: 2, height: 2 * RACK_UNIT - 0.8, depth: 430, groups: [
    makeGroup({ id: 'lan', kind: 'rj45', count: 4, prefix: 'LAN ', face: 'rear' }), makeGroup({ id: 'psu', kind: 'inlet', count: 1, labels: ['Power'], face: 'rear' })] }),
  small('gen-storage', 'Network storage, desktop', 'storage', [168, 165, 230], { groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 2, prefix: 'LAN ', face: 'rear' }), pack] }),
  rack('gen-recorder', 'Camera recorder', 'recorder', { finish: 'black', depth: 380, groups: [
    makeGroup({ id: 'usb', kind: 'usb', count: 1, labels: ['USB'] }), one('lan', 'LAN', { face: 'rear', speed: null }), mains] }),
  rack('gen-ups-2u', 'Battery backup', 'ups', { finish: 'black', units: 2, height: 2 * RACK_UNIT - 0.8, depth: 480, groups: [
    makeGroup({ id: 'out', kind: 'outlet', count: 6, rows: 2, order: 'across', face: 'rear' }), one('net', 'Network', { face: 'rear', role: 'management', speed: 100 }), mains] }),
  rack('gen-pdu-1u', 'Power strip', 'pdu', { finish: 'black', depth: 60, groups: [
    makeGroup({ id: 'out', kind: 'outlet', count: 8 }), makeGroup({ id: 'in', kind: 'inlet', count: 1, labels: ['In'], face: 'rear' })] }),

  /* tidies and shelves */
  rack('gen-tidy-1u', 'Cable tidy', 'cable-manager', { depth: 70 }),
  rack('gen-shelf-1u', 'Shelf', 'shelf', { depth: 350 }),
  rack('gen-blank-1u', 'Blank panel', 'blank', { depth: 12 }),

  /* out in the building. Some makes of these stop at 100 Mb, so nobody can say how fast an unnamed one should go. */
  makeTemplate({ id: 'gen-ap', maker: '', model: 'Wi-Fi access point', kind: 'access-point', form: 'ceiling', width: 206, height: 206, depth: 46, finish: 'white', groups: [one('lan', 'LAN', { poe: 'at' })] }),
  makeTemplate({ id: 'gen-camera', maker: '', model: 'Network camera', kind: 'camera', form: 'wall', width: 120, height: 95, depth: 120, finish: 'white', groups: [one('lan', 'LAN', { poe: 'af', speed: 100 })] }),
  small('gen-phone', 'Desk phone', 'phone', [190, 60, 200], { groups: [one('lan', 'LAN', { poe: 'af', speed: null }), one('pc', 'PC', { speed: null })] }),
  small('gen-printer', 'Printer', 'printer', [420, 380, 420], { finish: 'white', groups: [one('lan', 'LAN', { speed: null }), mains] }),
  small('gen-computer', 'Computer', 'computer', [95, 290, 290], { groups: [one('lan', 'LAN'), mains] }),
  small('gen-laptop', 'Laptop', 'laptop', [320, 18, 220], { finish: 'silver', groups: [one('lan', 'LAN'), pack] }),
  small('gen-mobile', 'Phone or tablet', 'mobile', [135, 195, 7], { finish: 'black' }), // it charges by itself, so there is nothing on it to record a cable in
  makeTemplate({ id: 'gen-tv', maker: '', model: 'Screen', kind: 'tv', form: 'wall', width: 1110, height: 640, depth: 60, groups: [one('lan', 'LAN', { speed: null }), mains] }),
  small('gen-speaker', 'Music player', 'speaker', [140, 90, 120], { groups: [one('lan', 'LAN', { speed: 100 }), mains] }),
  small('gen-till', 'Till', 'till', [350, 300, 250], { groups: [one('lan', 'LAN', { speed: null }), pack] }),
  small('gen-controller', 'Controller', 'controller', [110, 100, 75], { finish: 'beige', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 2, speed: 100 }), pack] }),
  small('gen-sensor', 'Sensor hub', 'sensor', [90, 28, 90], { finish: 'white', groups: [one('lan', 'LAN', { poe: 'af', speed: 100 })] }),
  makeTemplate({ id: 'gen-door', maker: '', model: 'Door reader', kind: 'door', form: 'wall', width: 80, height: 120, depth: 25, groups: [one('lan', 'LAN', { poe: 'af', speed: 100 })] }),
  small('gen-iot', 'Smart device', 'iot', [80, 40, 80], { finish: 'white', groups: [one('lan', 'LAN', { speed: 100 }), pack] }),
  small('gen-other', 'Other device', 'other', [160, 34, 120], { finish: 'graphite', groups: [makeGroup({ id: 'lan', kind: 'rj45', count: 2, speed: null }), pack] }),
];
