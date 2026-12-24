// Everything Farend stores or sends is described once, here.
// The server, the website, the scanner and the sample site all use these shapes.
//
// Rules worth knowing:
//  - Stored documents are always complete: no optional fields. Missing text is '' and missing numbers are null.
//  - Patches (the `…Patch` schemas) may hold any subset of fields and never carry defaults.
//  - Build new things with the `make…` helpers in ./make.ts so every field is present.
import { z } from 'zod';

export const SCHEMA_VERSION = 1;

/* ------------------------------------------------------------------ small pieces */

export const Id = z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/, 'Not a valid id')
  .refine((id) => !(id in Object.prototype), 'Not a valid id'); // 'constructor' and friends already mean something in a plain object
const name = z.string().trim().min(1, 'Give it a name').max(120);
const line = z.string().trim().max(160);
const note = z.string().max(4000);
const iso = z.iso.datetime();

export const MAC_RE = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;
/** Always lower case with colons, or '' when unknown. */
export const Mac = z.union([z.literal(''), z.string().regex(MAC_RE, 'Use a hardware address like 00:00:5e:00:53:1b')]);
/** IPv4 or IPv6, or '' when unknown. IPv6 is kept in small letters; records from before that can still have capitals. */
export const Ip = z.union([z.literal(''), z.ipv4(), z.ipv6().toLowerCase()]);
/** Things kept by id, up to so many. They are counted first, because otherwise each one is checked before anybody hears that there are too many. */
export const byId = <T extends z.ZodType>(thing: T, most: number, tooMany: string) => z.preprocess((all, ctx) => {
  if (all && typeof all === 'object' && Object.keys(all).length > most) ctx.addIssue({ code: 'custom', message: tooMany });
  return all;
}, z.record(Id, thing));
export const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #2563c9');

export const DeviceKind = z.enum([
  'modem', // where the internet comes in: ISP box, NTD, ONT
  'router', 'firewall', 'switch', 'patch-panel', 'access-point',
  'server', 'storage', 'recorder', 'ups', 'pdu',
  'camera', 'phone', 'printer', 'computer', 'laptop', 'mobile', 'tv', 'speaker',
  'till', 'controller', 'sensor', 'door', 'iot',
  'cable-manager', 'shelf', 'blank', 'other',
]);
export type DeviceKind = z.infer<typeof DeviceKind>;

export const PortKind = z.enum(['rj45', 'sfp', 'qsfp', 'fiber', 'coax', 'rj11', 'usb', 'console', 'outlet', 'inlet', 'dc']);
export type PortKind = z.infer<typeof PortKind>;

export const Poe = z.enum(['none', 'af', 'at', 'bt']);
export type Poe = z.infer<typeof Poe>;

/** How sure we are about something in the record. */
export const Status = z.enum(['confirmed', 'to-confirm', 'flagged']);
export type Status = z.infer<typeof Status>;

/* ------------------------------------------------------------------ equipment library */

/** The most sockets one type of equipment can have: so many groups of so many. */
const [MOST_GROUPS, MOST_IN_GROUP] = [24, 96];

const PortGroupShape = {
  id: Id, // 'lan', 'sfp', 'wan'. A port's id is `${group.id}-${n}`, n counting from 1.
  kind: PortKind,
  count: z.int().min(1).max(MOST_IN_GROUP),
  rows: z.int().min(1).max(6),
  /** 'down': 1 above 2, 3 above 4 (most switches). 'across': the top row fills first (most patch panels). */
  order: z.enum(['down', 'across']),
  /** The first printed number. */
  start: z.int().min(0).max(9999),
  /** Printed before the number, e.g. 'SFP+ '. */
  prefix: z.string().max(12),
  /** Printed names that replace prefix + number, e.g. ['WAN', 'DMZ']. Empty when not used. */
  labels: z.array(z.string().max(16)).max(MOST_IN_GROUP),
  /** Leave a small gap after this many columns. 0 for none. */
  block: z.int().min(0).max(48),
  /** Fastest speed in Mb/s, or null when it does not apply (power, console) or nobody can say. */
  speed: z.int().min(1).max(800_000).nullable(),
  poe: Poe,
  role: z.enum(['lan', 'wan', 'uplink', 'management', 'power']),
  face: z.enum(['front', 'rear']),
  /** Left edge in mm from the left of the face, or null to be laid out automatically. */
  x: z.number().min(0).max(1200).nullable(),
  /** Top edge of the first row in mm from the top of the face, or null for halfway up. */
  y: z.number().min(0).max(1200).nullable().default(null),
};
export const PortGroup = z.object(PortGroupShape);
export type PortGroup = z.infer<typeof PortGroup>;

const TemplateShape = {
  id: Id,
  maker: line,
  model: name,
  kind: DeviceKind,
  /** 'rack' bolts to the rails; 'desktop' sits on a shelf; 'wall' and 'ceiling' live out in the building. */
  form: z.enum(['rack', 'desktop', 'wall', 'ceiling']),
  /** Height in rack units. 0 when it does not bolt to a rack. */
  units: z.int().min(0).max(20),
  /** Millimetres. Rack gear is 482.6 wide (10-inch gear is 254) including the ears. */
  width: z.number().min(10).max(1200),
  height: z.number().min(5).max(1200),
  depth: z.number().min(5).max(1400),
  finish: z.enum(['black', 'graphite', 'silver', 'white', 'blue', 'red', 'beige']),
  groups: z.array(PortGroup).max(MOST_GROUPS),
  /** How many drives slide out of the front. null when nobody has said, and the drawing has a guess. */
  drives: z.int().min(0).max(24).nullable().default(null),
  /** Where the port layout was checked, or ''. */
  source: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]),
  custom: z.boolean(),
};
export const Template = z.object(TemplateShape);
export type Template = z.infer<typeof Template>;

/* ------------------------------------------------------------------ the record of a site */

export const Room = z.object({ id: Id, name });
export type Room = z.infer<typeof Room>;

export const RackKind = z.enum(['floor', 'wall', 'open', 'shelf']);
export type RackKind = z.infer<typeof RackKind>;

const RackShape = {
  id: Id,
  name,
  roomId: Id.nullable(),
  kind: RackKind,
  units: z.int().min(1).max(60),
  inches: z.union([z.literal(19), z.literal(10)]),
  depth: z.number().min(150).max(1400),
  /** Racks are shown left to right in this order. */
  order: z.number(),
  notes: note,
};
export const Rack = z.object(RackShape);
export type Rack = z.infer<typeof Rack>;
export const RackPatch = z.object(RackShape).omit({ id: true }).partial().strict();

/** Where a device lives: bolted or shelved in a rack, or somewhere out in the building. */
export const Place = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('rack'),
    rackId: Id,
    /** The lowest rack unit it fills. Unit 1 is at the bottom. */
    u: z.int().min(1).max(60),
    /** Millimetres from the left rail as you stand in front of it, for small gear sharing a shelf. 0 for full-width gear. */
    offset: z.number().min(0).max(1200),
    side: z.enum(['front', 'rear']),
  }),
  z.object({ type: z.literal('room'), roomId: Id.nullable(), spot: line }),
]);
export type Place = z.infer<typeof Place>;

export const PortNote = z.object({
  /** What someone wrote on the label, when it differs from the printed number. */
  label: z.string().trim().max(60),
  vlan: z.string().trim().max(60),
  note,
  /** Turned off on purpose. */
  off: z.boolean(),
});
export type PortNote = z.infer<typeof PortNote>;
export const PortNotePatch = PortNote.partial().strict();

const DeviceShape = {
  id: Id,
  name,
  kind: DeviceKind,
  templateId: Id,
  place: Place,
  status: Status,
  /** Why it is flagged, or ''. */
  flag: line,
  ip: Ip,
  mac: Mac,
  hostname: line,
  serial: line,
  firmware: line,
  asset: line,
  /** Where to log in to it, e.g. https://10.20.0.1 */
  link: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]),
  notes: note,
  /** Tell people when it stops answering. */
  watch: z.boolean(),
  ports: byId(PortNote, MOST_GROUPS * MOST_IN_GROUP, 'A device can have notes on 2,304 ports at most'),
};
export const Device = z.object(DeviceShape);
export type Device = z.infer<typeof Device>;
export const DevicePatch = z.object(DeviceShape).omit({ id: true, ports: true }).partial().strict();
export type DevicePatch = z.infer<typeof DevicePatch>;

export const CableEnd = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('port'),
    deviceId: Id,
    portId: Id,
    /** Patch panels have a front jack and a punched-down back. Everything else only has a front. */
    side: z.enum(['front', 'back']),
  }),
  /** Somewhere we know in words only, e.g. 'Wall jack behind the bar'. */
  z.object({ type: z.literal('place'), text: name }),
  /** The outside world, e.g. 'Fibre to the premises'. */
  z.object({ type: z.literal('internet'), text: name }),
]);
export type CableEnd = z.infer<typeof CableEnd>;

export const CableKind = z.enum([
  'cat5e', 'cat6', 'cat6a', 'cat7', 'cat8', 'fiber-single', 'fiber-multi', 'dac', 'coax', 'phone', 'console', 'power', 'other',
  /** Nobody has said. */
  'unknown',
]);
export type CableKind = z.infer<typeof CableKind>;

const CableShape = {
  id: Id,
  a: CableEnd,
  b: CableEnd,
  kind: CableKind,
  /** The jacket's, or null when nobody has said. A made-up one would send somebody looking for the wrong lead. */
  color: Hex.nullable(),
  /** What is printed on the cable's label. */
  label: z.string().trim().max(60),
  meters: z.number().min(0).max(100_000).nullable(),
  /** Mb/s, as written down. The live speed comes from the network. */
  speed: z.int().min(1).max(800_000).nullable(),
  /** Watts, as written down. */
  watts: z.number().min(0).max(2000).nullable(),
  status: Status,
  flag: line,
  notes: note,
  /** Who said so. */
  origin: z.enum(['person', 'network', 'import']),
};
export const Cable = z.object(CableShape);
export type Cable = z.infer<typeof Cable>;
export const CablePatch = z.object(CableShape).omit({ id: true }).partial().strict();
export type CablePatch = z.infer<typeof CablePatch>;

export const PhotoOn = z.discriminatedUnion('type', [
  z.object({ type: z.literal('site') }),
  z.object({ type: z.literal('rack'), rackId: Id }),
  z.object({ type: z.literal('device'), deviceId: Id }),
  z.object({ type: z.literal('port'), deviceId: Id, portId: Id }),
  z.object({ type: z.literal('cable'), cableId: Id }),
]);
export type PhotoOn = z.infer<typeof PhotoOn>;

const PhotoShape = {
  id: Id,
  on: PhotoOn,
  caption: line,
  width: z.int().min(1).max(20_000),
  height: z.int().min(1).max(20_000),
  takenAt: iso,
  by: line,
};
export const Photo = z.object(PhotoShape);
export type Photo = z.infer<typeof Photo>;
export const PhotoPatch = z.object({ caption: line, on: PhotoOn }).partial().strict();

/** The most a site may hold. */
export const MOST_IN_SITE = { rooms: 500, racks: 200, devices: 5000, cables: 20_000, photos: 5000 } as const;
/** And the most ports on all its gear together, because a small file can hold thousands of devices with thousands of ports each. */
export const MOST_PORTS = 250_000;
/** Types of equipment it keeps a copy of. */
export const MOST_TYPES = 2000;

const SiteShape = {
  id: Id,
  schema: z.literal(SCHEMA_VERSION),
  /** Goes up by one each time the record changes. */
  version: z.int().min(0),
  name,
  /** A short code for labels, e.g. 'SBC'. */
  code: z.string().trim().max(12),
  address: line,
  notes: note,
  createdAt: iso,
  updatedAt: iso,
  rooms: z.array(Room).max(MOST_IN_SITE.rooms),
  racks: z.array(Rack).max(MOST_IN_SITE.racks),
  /** A copy of every equipment type this site uses, so a site always stands on its own. */
  templates: byId(Template, MOST_TYPES, 'A site can keep 2,000 types of equipment at most'),
  devices: z.array(Device).max(MOST_IN_SITE.devices),
  cables: z.array(Cable).max(MOST_IN_SITE.cables),
  photos: z.array(Photo).max(MOST_IN_SITE.photos),
};
export const Site = z.object(SiteShape);
export type Site = z.infer<typeof Site>;
export const SitePatch = z.object({
  name: SiteShape.name, code: SiteShape.code, address: SiteShape.address, notes: SiteShape.notes,
}).partial().strict();

/* ------------------------------------------------------------------ changes to a site */

/** Where in its list to put something. Undo uses it, so things go back where they were; otherwise they go at the end. */
const at = z.int().min(0).optional();

export const Op = z.discriminatedUnion('op', [
  z.object({ op: z.literal('site.update'), patch: SitePatch }),
  z.object({ op: z.literal('room.add'), room: Room, at }),
  z.object({ op: z.literal('room.update'), id: Id, patch: Room.omit({ id: true }).partial().strict() }),
  z.object({ op: z.literal('room.remove'), id: Id }),
  z.object({ op: z.literal('rack.add'), rack: Rack, at }),
  z.object({ op: z.literal('rack.update'), id: Id, patch: RackPatch }),
  /** Whatever was in the rack moves to its room rather than disappearing. */
  z.object({ op: z.literal('rack.remove'), id: Id }),
  z.object({ op: z.literal('template.put'), template: Template }),
  z.object({ op: z.literal('device.add'), device: Device, at }),
  z.object({ op: z.literal('device.update'), id: Id, patch: DevicePatch }),
  /** Its cables and photos go with it. */
  z.object({ op: z.literal('device.remove'), id: Id }),
  z.object({ op: z.literal('port.update'), deviceId: Id, portId: Id, patch: PortNotePatch }),
  z.object({ op: z.literal('cable.add'), cable: Cable, at }),
  z.object({ op: z.literal('cable.update'), id: Id, patch: CablePatch }),
  z.object({ op: z.literal('cable.remove'), id: Id }),
  z.object({ op: z.literal('photo.add'), photo: Photo, at }),
  z.object({ op: z.literal('photo.update'), id: Id, patch: PhotoPatch }),
  z.object({ op: z.literal('photo.remove'), id: Id }),
]);
export type Op = z.infer<typeof Op>;
export const Ops = z.array(Op).min(1).max(5000);

/* ------------------------------------------------------------------ what the network says */

export const NameSource = z.enum(['dns', 'mdns', 'netbios', 'upnp', 'wsd', 'snmp', 'unifi', 'ubnt', 'mndp', 'web', 'cert', 'lldp']);
export type NameSource = z.infer<typeof NameSource>;

export const Service = z.object({
  port: z.int().min(0).max(65535),
  proto: z.enum(['tcp', 'udp']),
  /** Plain words: 'Web page', 'Remote desktop', 'File sharing'. */
  name: z.string().max(80),
  /** What it said about itself, e.g. a web page title. */
  detail: z.string().max(300),
});
export type Service = z.infer<typeof Service>;

export const Host = z.object({
  /** The hardware address when we know it, otherwise `ip-10-0-0-5`. Stable between scans. */
  key: Id,
  mac: Mac,
  ips: z.array(z.string().max(45)).max(64),
  /** The best name we found, or ''. */
  name: z.string().max(160),
  names: z.array(z.object({ source: NameSource, name: z.string().max(200) })).max(32),
  /** Who made it, from the hardware address or what it says about itself. */
  maker: z.string().max(120),
  model: z.string().max(160),
  system: z.string().max(200),
  kind: DeviceKind,
  /** 0 to 1. */
  confidence: z.number().min(0).max(1),
  /** Why we think it is that kind of thing, in plain words. */
  because: z.array(z.string().max(200)).max(12),
  services: z.array(Service).max(64),
  /** A web page to manage it, or ''. */
  link: z.string().max(300),
  online: z.boolean(),
  /** Milliseconds to answer, or null. */
  rtt: z.number().nullable(),
  /** Phones and laptops invent a hardware address per network, so it can change. */
  privateMac: z.boolean(),
  /** On Wi-Fi: the access point's host key, or ''. */
  wifiVia: z.string().max(80),
  firstSeen: iso,
  lastSeen: iso,
});
export type Host = z.infer<typeof Host>;

export const Neighbour = z.object({
  source: z.enum(['lldp', 'cdp', 'unifi', 'mndp']),
  name: z.string().max(200),
  port: z.string().max(120),
  mac: Mac,
  ip: z.string().max(45),
  about: z.string().max(400),
});
export type Neighbour = z.infer<typeof Neighbour>;

export const SwitchPort = z.object({
  /** The switch's own number for it. */
  index: z.int(),
  /** The switch's own name for it, e.g. 'Gi1/0/17' or 'Port 17'. */
  name: z.string().max(120),
  /** What someone typed on the switch as its description. */
  alias: z.string().max(200),
  /** The number printed on the front, when we can work it out. */
  number: z.int().nullable(),
  kind: PortKind,
  up: z.boolean(),
  enabled: z.boolean(),
  /** Mb/s, or null when down or unknown. */
  speed: z.int().nullable(),
  maxSpeed: z.int().nullable(),
  /** Watts being delivered: 0 when it powers nothing. null when it is not a PoE port, or is powering something and the switch won't say how much. */
  watts: z.number().nullable(),
  poe: Poe,
  vlan: z.string().max(80),
  /** Hardware addresses learned on this port. */
  macs: z.array(Mac).max(4096),
  neighbour: Neighbour.nullable(),
  errors: z.int().nullable(),
});
export type SwitchPort = z.infer<typeof SwitchPort>;

export const SwitchView = z.object({
  hostKey: Id,
  name: z.string().max(200),
  maker: z.string().max(120),
  model: z.string().max(160),
  serial: z.string().max(120),
  firmware: z.string().max(200),
  source: z.enum(['snmp', 'unifi']),
  ports: z.array(SwitchPort).max(1024),
  /** When it said this. Set as a scan is folded in, because a switch nobody asked since keeps its last answer. */
  readAt: iso.optional(),
});
export type SwitchView = z.infer<typeof SwitchView>;

/** One proven or likely link, worked out from everything the switches said. */
export const SeenLink = z.object({
  /** Which switch and which port on it (SwitchPort.index). */
  switchKey: Id,
  portIndex: z.int(),
  /** What is on the far end. */
  hostKey: Id,
  /** The far end's own port, when it told us (LLDP and friends). */
  farPort: z.string().max(120),
  confidence: z.enum(['certain', 'likely', 'guess']),
  because: z.string().max(300),
});
export type SeenLink = z.infer<typeof SeenLink>;

/** The eight steps of a scan, in order: one for each wire in the cable. */
export const STAGES = ['network', 'sweep', 'addresses', 'names', 'services', 'switches', 'cables', 'kinds'] as const;
export const StageId = z.enum(STAGES);
export type StageId = z.infer<typeof StageId>;
export const Stage = z.object({
  id: StageId,
  state: z.enum(['waiting', 'running', 'done', 'skipped', 'failed']),
  /** 0 to 1 while running. */
  progress: z.number().min(0).max(1),
  /** Plain words, e.g. '18 answered'. */
  note: z.string().max(200),
});
export type Stage = z.infer<typeof Stage>;

export const Advice = z.object({
  id: Id,
  tone: z.enum(['info', 'tip', 'warning']),
  title: z.string().max(160),
  text: z.string().max(600),
});
export type Advice = z.infer<typeof Advice>;

/** Where the scan was run from. */
export const Vantage = z.object({
  machine: z.string().max(120),
  networks: z.array(z.object({
    adapter: z.string().max(80),
    ip: z.string().max(45),
    cidr: z.string().max(60),
    gateway: z.string().max(45),
  })).max(32),
  targets: z.array(z.string().max(80)).max(256),
});
export type Vantage = z.infer<typeof Vantage>;

export const ScanReport = z.object({
  id: Id,
  startedAt: iso,
  finishedAt: iso,
  vantage: Vantage,
  stages: z.array(Stage).max(8),
  hosts: z.array(Host).max(20_000),
  switches: z.array(SwitchView).max(1000),
  links: z.array(SeenLink).max(50_000),
  advice: z.array(Advice).max(32),
});
export type ScanReport = z.infer<typeof ScanReport>;

export const ScanSpeed = z.enum(['gentle', 'normal']);
export const ScanRequest = z.object({
  /** Networks, ranges or single addresses: '10.0.0.0/24', '10.0.0.10-50', '10.0.0.5'. */
  targets: z.array(z.string().trim().min(1).max(80)).min(1, 'Choose a network to scan').max(64),
  speed: ScanSpeed,
  /** Look for open doors (web pages, file sharing, printers) to help name things. */
  services: z.boolean(),
  /** Saved logins to try on switches. */
  credentialIds: z.array(Id).max(32),
});
export type ScanRequest = z.infer<typeof ScanRequest>;

export const Watch = z.object({
  on: z.boolean(),
  /** Minutes between looks. */
  every: z.int().min(5).max(1440),
  request: ScanRequest.nullable(),
});
export type Watch = z.infer<typeof Watch>;

/** Everything the network has told us about one site so far. */
export const SiteLive = z.object({
  siteId: Id,
  hosts: z.array(Host),
  switches: z.array(SwitchView),
  links: z.array(SeenLink),
  lastScan: ScanReport.omit({ hosts: true, switches: true, links: true }).nullable(),
  /** Host keys someone chose to hide. */
  hidden: z.array(Id),
  /** Suggestion ids someone said no to. */
  dismissed: z.array(z.string().max(200)),
  watch: Watch,
});
export type SiteLive = z.infer<typeof SiteLive>;

/* ------------------------------------------------------------------ people and settings */

export const Role = z.enum(['admin', 'editor', 'viewer']);
export type Role = z.infer<typeof Role>;

export const Email = z.string().trim().toLowerCase().pipe(z.email('Use an email address'));
export const Password = z.string().min(10, 'Use at least 10 characters').max(200);

export const User = z.object({
  id: Id, name, email: z.string(), role: Role, createdAt: iso, lastSeenAt: iso.nullable(),
});
export type User = z.infer<typeof User>;

export const NewUser = z.object({ name, email: Email, password: Password, role: Role });
export type NewUser = z.infer<typeof NewUser>;

/** The one site a login is for. Without one it is for every site. */
const oneSite = Id.nullish();
/** A saved login for asking switches what is plugged in. Secrets go in and never come back out. */
export const NewCredential = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('snmp-community'), name, siteId: oneSite, community: z.string().min(1).max(200),
  }),
  z.object({
    type: z.literal('snmp-v3'), name, siteId: oneSite, user: z.string().min(1).max(120),
    authProtocol: z.enum(['none', 'md5', 'sha', 'sha256', 'sha512']), authKey: z.string().max(200),
    privProtocol: z.enum(['none', 'des', 'aes', 'aes256']), privKey: z.string().max(200),
  }),
  z.object({
    type: z.literal('unifi'), name, siteId: oneSite,
    /** The console's address, e.g. 192.168.1.1 */
    address: z.string().trim().min(1).max(200), apiKey: z.string().trim().min(8).max(400),
    /** Consoles usually have a home-made certificate. */
    allowSelfSigned: z.boolean(),
  }),
]);
export type NewCredential = z.infer<typeof NewCredential>;

export const Credential = z.object({
  id: Id, name, type: z.enum(['snmp-community', 'snmp-v3', 'unifi']),
  /** The one site it is for, or null for every site. */
  siteId: Id.nullable(),
  /** Safe to show, e.g. '192.168.1.1' or 'user monitor'. */
  hint: z.string(), createdAt: iso, lastUsedAt: iso.nullable(),
});
export type Credential = z.infer<typeof Credential>;
/** A scan sends a community to everything it finds as plain text, so a login for one client's site is never used at another's. */
export const isForSite = (login: Pick<Credential, 'siteId'>, siteId: string): boolean => login.siteId === null || login.siteId === siteId;

export const Probe = z.object({
  id: Id, name, siteId: Id, createdAt: iso, lastReportAt: iso.nullable(), machine: z.string(),
});
export type Probe = z.infer<typeof Probe>;

export const Share = z.object({
  on: z.boolean(),
  /** There is a code, though it may be turned off. Turning it on again brings back the same one. */
  made: z.boolean(),
  /** The full address to put in a QR code, or '' while sharing is off. */
  url: z.string(),
  /** Show addresses to people who only have the code. Notes never leave Farend. */
  details: z.boolean(),
  views: z.int(),
});
export type Share = z.infer<typeof Share>;

export const Activity = z.object({
  id: z.int(), siteId: Id, at: iso, who: z.string(), text: z.string(),
  /** Which record version this produced. */
  version: z.int(),
  /** Farend still has what it takes to go back on it. */
  canUndo: z.boolean(),
});
export type Activity = z.infer<typeof Activity>;

export const SiteCard = z.object({
  id: Id, name, code: z.string(), address: z.string(), updatedAt: iso,
  racks: z.int(), devices: z.int(), cables: z.int(),
  /** Things worth a look, and devices on watch that have gone quiet. */
  toCheck: z.int(), quiet: z.int(), lastScanAt: iso.nullable(),
  /** How many of each type of equipment are in it, by type id. */
  uses: z.record(z.string(), z.int()),
});
export type SiteCard = z.infer<typeof SiteCard>;

export const SearchHit = z.object({
  siteId: Id, siteName: z.string(),
  type: z.enum(['site', 'rack', 'device', 'port', 'cable', 'host']),
  /** deviceId, cableId, rackId, host key or siteId. */
  id: z.string(), portId: z.string(),
  title: z.string(), detail: z.string(),
});
export type SearchHit = z.infer<typeof SearchHit>;

export const NetworkChoice = z.object({
  adapter: z.string(), ip: z.string(), cidr: z.string(), gateway: z.string(),
  /** How many addresses are in it. */
  size: z.int(),
  /** 'Wired', 'Wi-Fi', 'VPN', 'Virtual'. */
  type: z.enum(['wired', 'wifi', 'vpn', 'virtual', 'other']),
  /** The one most people want. */
  suggested: z.boolean(),
});
export type NetworkChoice = z.infer<typeof NetworkChoice>;

export const Settings = z.object({
  /** The address other people use to open Farend, for QR codes. '' to work it out. */
  publicUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]),
});
export type Settings = z.infer<typeof Settings>;

export const AppState = z.object({
  /** True until the first person has been set up. */
  setupNeeded: z.boolean(),
  /** Setting up from another machine needs the code printed where Farend was started. */
  setupCodeNeeded: z.boolean(),
  user: User.nullable(),
  version: z.string(),
  /** Addresses this Farend can be opened at. */
  addresses: z.array(z.string()),
  settings: Settings,
});
export type AppState = z.infer<typeof AppState>;

/** Messages pushed to every open page of a site. */
export const SiteEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ops'), ops: z.array(Op), version: z.int(), who: z.string(), from: z.string() }),
  z.object({ type: z.literal('live'), live: SiteLive }),
  /** `targets` is where this scan is looking, and `recent` the newest names it has found. */
  z.object({ type: z.literal('scan'), scanId: Id, targets: z.array(z.string()), stages: z.array(Stage), found: z.int(), recent: z.array(z.string()) }),
  z.object({ type: z.literal('scan-ended'), scanId: Id, ok: z.boolean(), message: z.string() }),
  /** The name of whoever is listening, or what they may do, was changed. Their page asks again who they are. */
  z.object({ type: z.literal('you') }),
]);
export type SiteEvent = z.infer<typeof SiteEvent>;
