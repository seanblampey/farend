// The changes a list of devices would make, without making them.
import { makeDevice } from '../../make.ts';
import { OpError } from '../../ops.ts';
import type { Device, DevicePatch, Op, Place, Site } from '../../schema.ts';
import { count, listOf } from '../../words.ts';
import { guessKind } from '../kinds.ts';
import { isFull, MOST_DEVICES, MOST_OPS, type Problem } from '../limits.ts';
import { isEmptyPort } from '../marks.ts';
import type { Opened } from '../sheet.ts';
import { Changes, type Choices, type Difference } from './change.ts';
import { factsOf, type Fact } from './facts.ts';
import { Fitting, type Move } from './fit.ts';
import { joinRows } from './join.ts';
import { matchRows, whichOne } from './match.ts';
import { Models } from './models.ts';
import { Places, type Meant, type NewRack, type RackUnit } from './places.ts';
import { deviceRows, type Said } from './rows.ts';

export type DeviceChanges = {
  ops: Op[]; problems: Problem[]; stopsAt: number | null;
  /** Devices on record that the sheet has nothing new about. */
  already: number;
  differs: Difference[];
  /** Racks the sheet names that aren't on record, in the order it names them. */
  racks: NewRack[];
  /** What is worth knowing about the sheet as a whole. */
  remarks: string[];
};

export function planDevices(site: Site, sheet: Opened, { flip = [], racks }: Choices, keep: 'sheet' | 'record'): DeviceChanges {
  const problems: Problem[] = [];
  const tell = (row: number, message: string): void => { problems.push({ row, message }); };
  const rows = joinRows(deviceRows(sheet, problems), problems).filter((s) => {
    if (!s.name && saysMore(s)) tell(s.n, 'This row has no name, address or serial number, so there is no telling what it is.');
    return s.ours || (s.name && !isEmptyPort(s.name)); // 'Spare' is a gap in a rack and not a device
  });
  const places = new Places(site, rows, racks);
  const models = new Models(site);
  const fitting = new Fitting(site.devices, models.templates);
  const changes = new Changes(site, models, fitting, problems, keep === 'sheet', flip);
  const known = new Map<Said, Map<Device, Fact[]>>();
  const facts = (d: Device, s: Said): Fact[] => {
    const about = known.get(s) ?? new Map<Device, Fact[]>();
    if (!about.has(d)) known.set(s, about.set(d, factsOf(site, places, d, s)));
    return about.get(d) as Fact[];
  };
  const matches = matchRows(site, rows, facts);
  const matched = new Set([...matches.values()].filter((m) => typeof m === 'object' && m));

  const updates = new Map<string, DevicePatch>();
  const moves: Move[] = [];
  const outside: { device: Device; place: Place }[] = [];
  const fresh: { s: Said; device: Device }[] = [];
  const named = new Map<string, NewRack>();
  /** Counts what goes in a rack that isn't on record, whether or not somebody has said how tall it is. */
  const noteRack = (m: Meant | null): void => {
    if (!m || (m.rack ? !places.newRacks.includes(m.rack) : !m.missing)) return;
    const { name, u, units } = m.rack ? { name: m.rack.name, u: m.u, units: m.rack.units } : { ...m.missing as RackUnit, units: null };
    const had = named.get(name) ?? { name, top: 0, devices: 0, units };
    named.set(name, { ...had, top: Math.max(had.top, u), devices: had.devices + 1 });
  };
  let [already, noUnit] = [0, 0];

  const change = (d: Device, s: Said): void => {
    const { patch, moves: goes } = changes.from(d, s, facts(d, s));
    const isChanged = Object.keys(patch).length > 0;
    if (isChanged) updates.set(d.id, patch);
    const m = places.read(s);
    if (!m || !goes) {
      if (facts(d, s).some((f) => f.fact === 'place' && f.is === 'same')) noteRack(m);
      if (!isChanged) already++;
      return;
    }
    noteRack(m);
    const device = { ...d, ...patch };
    if (m.rack && m.u) moves.push({ n: s.n, device, rack: m.rack, u: m.u, side: m.side ?? (d.place.type === 'rack' ? d.place.side : 'front') });
    else outside.push({ device, place: places.outside(m) });
  };

  const add = (s: Said): void => {
    const model = models.named(s, s.kind ?? 'other', null);
    const kind = s.kind ?? (model && model.kind !== 'other' ? model.kind : [s.name, s.model, s.hostname].map(guessKind).find((k) => k !== 'other') ?? 'other');
    const t = models.use(models.named(s, kind, null) ?? models.general(kind, `${s.kindWords} ${s.name}`));
    const { name, flag, ip, mac, hostname, serial, asset, firmware, link } = s;
    const notes = [s.notes, s.extra].filter(Boolean).join('\n').slice(0, 4000);
    const m = places.read(s);
    noteRack(m);
    if (m?.rack && !m.u) noUnit++;
    // Until it is known what else goes in the rack, it is somewhere near it.
    const place: Place = m ? places.outside(m) : { type: 'room', roomId: null, spot: '' };
    fresh.push({ s, device: makeDevice({ name, kind, templateId: t.id, place, status: s.status ?? 'to-confirm', flag, ip, mac, hostname, serial, asset, firmware, link, notes }) });
    const twin = ip && !s.ours ? site.devices.find((d) => d.ip === ip && !matched.has(d)) : undefined;
    if (twin) tell(s.n, `${twin.name} has the address ${ip} too. If they are the same thing, give it the same name in both.`);
  };

  let stopsAt: number | null = null;
  for (const s of rows) {
    // Leaves room for whatever one more row can add. Something that moves may have to come out of its rack first.
    if (updates.size + 2 * moves.length + outside.length + fresh.length + models.added.size + places.newRacks.length + places.newRooms.length + 3 > MOST_OPS) { stopsAt = s.n; break; }
    const match = matches.get(s) ?? null;
    if (typeof match === 'number') tell(s.n, whichOne(s, match));
    else if (match) change(match, s);
    else if (site.devices.length + fresh.length >= MOST_DEVICES) { tell(s.n, isFull('devices', MOST_DEVICES)); break; } else add(s);
  }

  // What comes out of a rack goes first, because something else may be going there.
  for (const { device } of outside) fitting.take(device);
  const { steps, stuck } = fitting.move(moves);
  for (const { move, why } of stuck) tell(move.n, `${why.message} ${move.device.name} stays where it is.`);

  const added = fresh.map(({ s, device }): Device => {
    const m = places.read(s);
    if (!m?.rack || !m.u) return device;
    const place = fitting.spotFor({ n: s.n, device, rack: m.rack, u: m.u, side: m.side ?? 'front' });
    if (!(place instanceof OpError)) { const done = { ...device, place }; fitting.put(done); return done; }
    const room = places.roomOf(device.place);
    tell(s.n, `${place.message.replace(/\.$/, '')}, so ${device.name} ${room ? `goes in ${room} for now` : 'is not in the rack yet'}.`);
    return device;
  });

  const move = (d: Device, place: Place): Op => ({ op: 'device.update', id: d.id, patch: { place } });
  const ops: Op[] = [
    ...places.newRooms.map((room): Op => ({ op: 'room.add', room })),
    ...places.newRacks.map((rack): Op => ({ op: 'rack.add', rack })),
    ...[...models.added.values()].map((template): Op => ({ op: 'template.put', template })),
    ...[...updates].map(([id, patch]): Op => ({ op: 'device.update', id, patch })),
    ...outside.map(({ device, place }) => move(device, place)), ...steps.map((d) => move(d, d.place)),
    ...added.map((device): Op => ({ op: 'device.add', device })),
  ];
  const remarks = namesFrom(rows, fresh.map((f) => f.s));
  if (noUnit) remarks.push(`For ${count(noUnit, 'device')} the sheet gives a rack but no unit. ${noUnit === 1 ? 'It goes' : 'They go'} in the same room as the rack.`);
  const others = sheet.ours && matched.size && stopsAt === null ? site.devices.length - matched.size : 0;
  if (others) remarks.push(`${count(others, 'device')} in the record ${others === 1 ? 'is not in this sheet. It stays as it is' : 'are not in this sheet. They stay as they are'}.`);
  return { ops, problems: problems.sort((a, b) => a.row - b.row), stopsAt, already, differs: changes.differs, racks: [...named.values()], remarks };
}

const saysMore = ({ kind, model, extra, notes, where }: Said): boolean => !!(kind || model || extra || notes || Object.values(where).some(Boolean));

/** What new devices are called when the sheet doesn't say. */
function namesFrom(rows: Said[], fresh: Said[]): string[] {
  const nameless = fresh.filter((s) => s.namedBy);
  if (!nameless.length) return [];
  const by = [...new Set(nameless.map((s) => s.namedBy))];
  const words = listOf(by, by.length).replace(/ and (?=[^,]*$)/, ' or ');
  if (rows.every((s) => s.namedBy)) return [`The sheet has no names, so each device goes by its ${words}.`];
  return [`${count(nameless.length, 'device')} ${nameless.length === 1 ? 'has no name in the sheet, so it goes by its' : 'have no name in the sheet, so they go by their'} ${words}.`];
}
