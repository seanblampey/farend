// What someone with only the code from a label may see. It is built up from nothing, field by field, so anything added to a
// site later stays private until somebody decides otherwise.
import { matchHosts, portLive } from '../shared/live.ts';
import { portsOf, templateOf } from '../shared/lookup.ts';
import type { Cable, Device, Host, Neighbour, Photo, PortNote, Site, SiteLive, SwitchPort, SwitchView } from '../shared/schema.ts';

type Both = { site: Site; live: SiteLive };

/** `details` adds addresses, network names, photos and devices nobody has written down. Everything else private is never shared. */
export function trimForSharing(site: Site, live: SiteLive, details: boolean): Both {
  const shared = { site: trimSite(site, details), live: trimLive(site, live, details) };
  return { ...shared, live: withoutFalseAlarms(shared, { site, live }) };
}

/**
 * A link can look slower than it should be only because the page isn't told that something slow is plugged in there.
 * Its speed is left out as well, so that a light is never orange here and green for everyone who has signed in.
 */
function withoutFalseAlarms({ site, live }: Both, real: Both): SiteLive {
  const switches = new Set(live.switches.map((v) => v.hostKey)); // one that is in the record goes by its device's id here
  const alarms = new Set<SwitchPort>();
  for (const d of site.devices) {
    if (!switches.has(d.id)) continue;
    for (const portId of portsOf(templateOf(site, d)).keys()) {
      const { slow, port } = portLive(site, live, d.id, portId);
      if (slow && port && !portLive(real.site, real.live, d.id, portId).slow) alarms.add(port);
    }
  }
  if (!alarms.size) return live;
  return { ...live, switches: live.switches.map((v) => ({ ...v, ports: v.ports.map((p) => (alarms.has(p) ? { ...p, speed: null } : p)) })) };
}

function trimSite(s: Site, details: boolean): Site {
  const port = (p: PortNote): PortNote => ({ label: p.label, vlan: details ? p.vlan : '', note: '', off: p.off });
  const device = (d: Device): Device => ({
    id: d.id, name: d.name, kind: d.kind, templateId: d.templateId, place: d.place, status: d.status,
    ip: details ? d.ip : '', mac: details ? d.mac : '', hostname: details ? d.hostname : '',
    flag: '', serial: '', firmware: '', asset: '', link: '', notes: '', watch: d.watch, // it is what turns a dead link's light red
    ports: Object.fromEntries(Object.entries(d.ports).map(([id, p]) => [id, port(p)] as const).filter(([, p]) => p.label || p.vlan || p.off)),
  });
  const cable = (c: Cable): Cable => ({
    id: c.id, a: c.a, b: c.b, kind: c.kind, color: c.color, label: c.label, meters: c.meters, speed: c.speed, watts: c.watts, status: c.status,
    flag: '', notes: '', origin: 'person',
  });
  // Photos show serial numbers, sticky notes and whoever was in the room, so they count as details.
  const photo = (p: Photo): Photo => ({ id: p.id, on: p.on, caption: p.caption, width: p.width, height: p.height, takenAt: p.takenAt, by: '' });
  return {
    id: s.id, schema: s.schema, version: s.version, name: s.name, code: s.code, address: details ? s.address : '', notes: '',
    createdAt: s.createdAt, updatedAt: s.updatedAt,
    rooms: s.rooms.map((r) => ({ id: r.id, name: r.name })),
    racks: s.racks.map((r) => ({ id: r.id, name: r.name, roomId: r.roomId, kind: r.kind, units: r.units, inches: r.inches, depth: r.depth, order: r.order, notes: '' })),
    templates: Object.fromEntries(Object.entries(s.templates).map(([id, t]) => [id, { ...t, source: '' }])),
    devices: s.devices.map(device), cables: s.cables.map(cable), photos: details ? s.photos.map(photo) : [],
  };
}

function trimLive(site: Site, live: SiteLive, details: boolean): SiteLive {
  const recorded = matchHosts(site, live).device;
  const nameOf = new Map(site.devices.map((d) => [d.id, d.name]));
  const hidden = new Set(live.hidden);
  const shown = live.hosts.filter((h) => recorded.has(h.key) || (details && !hidden.has(h.key)));
  /** What was hidden before it was written down still answers or doesn't, but whatever else the network said about it stays hidden. */
  const inFull = (k: string): boolean => details && !hidden.has(k);
  // The usual keys are made from hardware and IP addresses, so each is swapped for the device's id in the record, or for a number.
  let n = 0;
  const number = (): string => { do n++; while (nameOf.has(`h${n}`)); return `h${n}`; };
  const keys = new Map(shown.map((h) => [h.key, recorded.get(h.key) ?? number()]));
  const key = (k: string): string => keys.get(k) ?? '';
  /** The name in the record stands in for the network name, which also lets the page pair the two up again. */
  const known = (k: string): string => nameOf.get(recorded.get(k) ?? '') ?? '';

  const host = (h: Host, all = inFull(h.key)): Host => ({
    key: key(h.key), name: all ? h.name : known(h.key), kind: h.kind, confidence: h.confidence, online: h.online,
    mac: all ? h.mac : '', ips: all ? h.ips : [], names: all ? h.names : [], maker: all ? h.maker : '', model: all ? h.model : '',
    system: '', because: [], services: [], link: '', rtt: null, privateMac: h.privateMac, wifiVia: key(h.wifiVia), firstSeen: h.firstSeen, lastSeen: h.lastSeen,
  });
  // Switches mention hidden devices too.
  const unseen = new Set(live.hosts.filter((h) => hidden.has(h.key)).flatMap((h) => [h.mac, h.name, ...h.ips, ...h.names.map((x) => x.name)]).filter(Boolean));
  const mayShow = (n: Neighbour): boolean => ![n.mac, n.ip, n.name].some((x) => unseen.has(x));
  const view = (v: SwitchView): SwitchView => ({
    hostKey: key(v.hostKey), name: inFull(v.hostKey) ? v.name : known(v.hostKey), maker: v.maker, model: v.model, serial: '', firmware: '', source: v.source,
    ports: v.ports.map((p) => ({
      index: p.index, name: p.name, number: p.number, kind: p.kind, up: p.up, enabled: p.enabled, speed: p.speed, maxSpeed: p.maxSpeed, watts: p.watts, poe: p.poe,
      alias: details ? p.alias : '', vlan: details ? p.vlan : '', macs: details ? p.macs.filter((m) => !unseen.has(m)) : [],
      neighbour: details && p.neighbour && mayShow(p.neighbour) ? p.neighbour : null, errors: null,
    })),
  });
  return {
    siteId: site.id,
    hosts: shown.map((h) => host(h)),
    switches: live.switches.filter((v) => keys.has(v.hostKey)).map(view),
    links: live.links.filter((l) => keys.has(l.switchKey) && keys.has(l.hostKey))
      .map((l) => ({ switchKey: key(l.switchKey), portIndex: l.portIndex, hostKey: key(l.hostKey), farPort: inFull(l.hostKey) ? l.farPort : '', confidence: l.confidence, because: '' })),
    lastScan: live.lastScan && {
      id: live.lastScan.id, startedAt: live.lastScan.startedAt, finishedAt: live.lastScan.finishedAt,
      vantage: { machine: '', networks: [], targets: [] }, stages: live.lastScan.stages.map((s) => ({ ...s, note: '' })), advice: [],
    },
    hidden: [], dismissed: [], watch: { on: false, every: 15, request: null },
  };
}
