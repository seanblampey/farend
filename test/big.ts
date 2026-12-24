// Makes sites far bigger than most people will ever have, to see what slows down.
//   node test/big.ts [--racks 12] [--devices 1000] > big.farend.json     a site file, ready to bring in from the Sites page
import { applyOps } from '../shared/ops.ts';
import { GENERIC } from '../shared/library/generic.ts';
import { emptyLive, makeCable, makeDevice, makeRack, makeRoom, makeSite, nowIso, portEnd } from '../shared/make.ts';
import type { SiteFile } from '../shared/routes.ts';
import type { Host, Op, ScanReport, Site, SiteLive } from '../shared/schema.ts';

const COLOURS = ['#2563c9', '#2f9e44', '#e8b007', '#8250c4', '#e0692e', '#b4bcbb', '#c92a2a', '#1aa3a3'];
const KINDS = [['gen-camera', 'camera', 'Camera'], ['gen-computer', 'computer', 'Desk'], ['gen-phone', 'phone', 'Phone'], ['gen-ap', 'access-point', 'Access point'], ['gen-printer', 'printer', 'Printer']] as const;
const macOf = (n: number): string => `00:00:5e:${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x.toString(16).padStart(2, '0')).join(':')}`;
const ipOf = (n: number): string => `10.${20 + (n >> 16)}.${(n >> 8) & 255}.${n & 255}`;

/** Racks of patch panels and 48-port switches, with everything else out in the building and wired back to them. */
export function bigSite({ racks = 12, devices = 1000, name = 'Everything Everywhere' }: { racks?: number; devices?: number; name?: string } = {}): Site {
  const typeOf = (id: string) => { const t = GENERIC.find((x) => x.id === id) ?? GENERIC.find((x) => x.id.startsWith(id)); if (!t) throw new Error(`No equipment called ${id}`); return t; };
  const [sw, panel] = [typeOf('gen-switch-48-poe'), typeOf('gen-panel-24')];
  const kinds = KINDS.map(([id, kind, word]) => ({ t: GENERIC.find((x) => x.id === id) ?? GENERIC.find((x) => x.kind === kind)!, kind, word }));
  const ops: Op[] = [sw, panel, ...new Set(kinds.map((k) => k.t))].map((template) => ({ op: 'template.put', template }));
  const rooms = Array.from({ length: 20 }, (_, i) => makeRoom(`Level ${1 + (i >> 2)}, area ${'ABCD'[i & 3]}`, `room-${i}`));
  ops.push(...rooms.map((room): Op => ({ op: 'room.add', room })));
  const jacks: { panel: string; port: string; sw: string; swPort: string }[] = [];
  let n = 1;
  for (let r = 0; r < racks; r++) {
    ops.push({ op: 'rack.add', rack: makeRack({ id: `rack-${r}`, name: `Rack ${r + 1}`, roomId: rooms[r % rooms.length].id, units: 42, order: r }) });
    for (let block = 0; block < 4; block++) {
      const top = 42 - block * 6;
      const swId = `sw-${r}-${block}`;
      ops.push({ op: 'device.add', device: makeDevice({ id: swId, name: `Switch ${r + 1}.${block + 1}`, kind: 'switch', templateId: sw.id, status: 'confirmed', ip: ipOf(n), mac: macOf(n++), place: { type: 'rack', rackId: `rack-${r}`, u: top - 1, offset: 0, side: 'front' } }) });
      for (const half of [0, 1]) {
        const id = `panel-${r}-${block}-${half}`;
        ops.push({ op: 'device.add', device: makeDevice({ id, name: `Panel ${r + 1}.${block * 2 + half + 1}`, kind: 'patch-panel', templateId: panel.id, status: 'confirmed', place: { type: 'rack', rackId: `rack-${r}`, u: half ? top - 2 : top, offset: 0, side: 'front' } }) });
        for (let p = 1; p <= 23; p++) jacks.push({ panel: id, port: `p-${p}`, sw: swId, swPort: `lan-${half * 24 + p}` });
      }
      // Each rack's switches join its top one, and the racks join up like a family tree.
      const above = block ? portEnd(`sw-${r}-0`, `sfp-${block + 1}`) : r ? portEnd(`sw-${(r - 1) >> 1}-0`, r % 2 ? 'lan-24' : 'lan-48') : null;
      if (above) ops.push({ op: 'cable.add', cable: makeCable({ id: `up-${r}-${block}`, a: portEnd(swId, 'sfp-1'), b: above, kind: 'fiber-multi', color: '#1aa3a3' }) });
    }
  }
  for (let i = 0; i < devices; i++) {
    const k = kinds[i % kinds.length];
    const id = `thing-${i}`;
    ops.push({ op: 'device.add', device: makeDevice({ id, name: `${k.word} ${i + 1}`, kind: k.kind, templateId: k.t.id, status: i % 9 ? 'confirmed' : 'to-confirm', ip: ipOf(n), mac: macOf(n++), place: { type: 'room', roomId: rooms[i % rooms.length].id, spot: `Desk ${i % 60}` } }) });
    const j = jacks[i];
    if (!j) continue;
    const first = k.t.groups.find((g) => g.kind === 'rj45');
    if (!first) continue;
    const color = COLOURS[i % COLOURS.length];
    ops.push({ op: 'cable.add', cable: makeCable({ id: `run-${i}`, kind: 'cat6', a: portEnd(j.panel, j.port, 'back'), b: portEnd(id, `${first.id}-1`), color, meters: 10 + (i % 60) }) });
    ops.push({ op: 'cable.add', cable: makeCable({ id: `lead-${i}`, kind: 'cat6', a: portEnd(j.sw, j.swPort), b: portEnd(j.panel, j.port, 'front'), color, meters: 0.5 }) });
  }
  return { ...applyOps(makeSite({ id: 'big-site', name, code: 'BIG' }), ops).site, version: 1 };
}

/** What a scan of that place would say: everything recorded answers, along with a crowd nobody wrote down. */
export function bigReport(site: Site, hosts: number, at = nowIso()): ScanReport {
  const host = (mac: string, ip: string, name: string, more: Partial<Host> = {}): Host => ({
    key: mac.replaceAll(':', '-'), mac, ips: [ip], name, names: [{ source: 'dns', name }], maker: 'Dell', model: '', system: '', kind: 'computer', confidence: 0.7, because: ['It shares files the way Windows does'],
    services: [], link: '', online: true, rtt: 1.2, privateMac: false, wifiVia: '', firstSeen: at, lastSeen: at, ...more,
  });
  const known = site.devices.filter((d) => d.mac).map((d) => host(d.mac, d.ip, d.name, { kind: d.kind }));
  const extra = Array.from({ length: Math.max(0, hosts - known.length) }, (_, i) => host(macOf(0x80_0000 + i), ipOf(0x8000 + i), `visitor-${i}`));
  return {
    id: 'scan-big', startedAt: at, finishedAt: at, vantage: { machine: 'big-computer', networks: [{ adapter: 'eth0', ip: '10.20.0.250', cidr: '10.20.0.0/16', gateway: '10.20.0.254' }], targets: ['10.20.0.0/16'] },
    stages: [], hosts: [...known, ...extra], switches: [], links: [], advice: [],
  };
}
export function bigLive(site: Site, hosts: number): SiteLive {
  const { hosts: found, switches, links, ...lastScan } = bigReport(site, hosts);
  return { ...emptyLive(site.id), hosts: found, switches, links, lastScan };
}

if (process.argv[1]?.endsWith('test/big.ts')) {
  const option = (name: string, usual: number): number => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? usual : Number(process.argv[i + 1]); };
  const file: SiteFile = { farend: 1, exportedAt: nowIso(), site: bigSite({ racks: option('racks', 12), devices: option('devices', 1000) }), photos: {} };
  process.stdout.write(JSON.stringify(file));
}
