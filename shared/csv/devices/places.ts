// Where a sheet says something is, against the rooms and racks on record.
import { templateOf, unitsHigh, whereIs } from '../../lookup.ts';
import { makeRack, makeRoom } from '../../make.ts';
import type { Device, Place, Rack, Room, Site } from '../../schema.ts';
import { MOST_RACKS, MOST_ROOMS } from '../limits.ts';
import { key, nameKey } from '../rules.ts';
import type { Said } from './rows.ts';

type Side = Extract<Place, { type: 'rack' }>['side'];
export type RackUnit = { name: string; /** 0 when the sheet doesn't say. */ u: number; /** null when the sheet doesn't say. */ side: Side | null };
/** What the words mean: a rack and the unit in it, or else a room and a spot. `missing` is a rack that isn't on record. */
export type Meant = { rack: Rack; u: number; side: Side | null } | { rack: null; room: string; spot: string; missing: RackUnit | null };
/** A rack that a sheet names and the record doesn't have. Nobody knows how tall it is until somebody says so. */
export type NewRack = { name: string; /** The highest unit the sheet mentions, or 0. */ top: number; devices: number; /** How tall somebody said it is, or null while it is left out. */ units: number | null };

const UNIT = /^(.+?)[\s,;:/-]*\b(?:units?|ru|u)[\s-]*(\d{1,2})(?:\s*(?:-|–|to)\s*u?(\d{1,2}))?(?:[\s,(]+(?:at the |in the |on the )?(front|back|rear)\)?)?$/i;
/** 'Main rack - 8' is only a unit when there is a rack called that. */
const BARE_UNIT = /^(.+?)\s*[-,;:/]\s*(\d{1,2})$/;
/** 'Rack 1, unit 12' is in a rack. 'Building 3, unit 12' is somebody's front door. */
const RACKISH = /\b(rack|cabinet|cab|enclosure|frame)\b/i;
/** Words for a spot rather than a room: 'Behind the bar', 'Desk 12'. */
const SPOT = /^(above|against|along|at|back of|behind|below|beside|between|bottom|by|ceiling|corner|counter|desk|hanging|in|inside|left|near|next|on|opposite|outside|over|right|shelf|top|under|underneath|up|wall|was in|window|with)\b/i;
const plainRack = (name: string): string => key(name.replace(/\b(rack|cabinet)\b/gi, ' '));

const unitWords = ({ name, u, side }: RackUnit): string => (u ? `${name}, unit ${u}${side === 'rear' ? ' at the back' : ''}` : name);
const both = (...words: string[]): string => words.filter(Boolean).join(', ');
const cut = (s: string, most: number): string => s.slice(0, most).trim();

export class Places {
  readonly newRooms: Room[] = [];
  readonly newRacks: Rack[] = [];
  private site: Site;
  /** By nameKey(). */
  private rooms: Map<string, Room>;
  private racks: Rack[];
  /** The longest names first, so that 'Bar, front' is found before 'Bar'. */
  private byLength: Room[];
  /** With nearly as many places as things, they are spots and not rooms. */
  private isVague: boolean;
  private known = new Map<Said, Meant | null>();

  constructor(site: Site, all: Said[], make: Record<string, number> = {}) {
    this.site = site;
    this.rooms = new Map([...site.rooms].reverse().map((r) => [nameKey(r.name), r]));
    this.byLength = [...site.rooms].sort((a, b) => b.name.length - a.name.length);
    this.racks = [...site.racks];
    const placed = all.filter((x) => !x.ours && x.where.place);
    const names = new Set(placed.map((x) => key(x.where.place.split(',')[0])));
    this.isVague = names.size > 12 && names.size > placed.length * 0.6;
    for (const [name, units] of Object.entries(make)) this.addRack(name, units, all);
  }

  private addRack(name: string, units: number, all: Said[]): void {
    if (this.findRack(name, '') || this.racks.length >= MOST_RACKS) return;
    const rooms = all.filter((x) => key(this.rackIn(x)?.name ?? '') === key(name)).map((x) => x.where.room || (x.where.rack && x.where.place)).filter(Boolean);
    const count = (room: string): number => rooms.filter((r) => key(r) === key(room)).length;
    const [most] = [...new Set(rooms)].sort((a, b) => count(b) - count(a));
    const order = this.racks.reduce((last, r) => Math.max(last, r.order), -1) + 1;
    const rack = makeRack({ name: cut(name, 120), units: Math.min(60, Math.max(1, Math.round(units))), kind: units > 18 ? 'floor' : 'wall', roomId: most ? this.roomId(this.splitRoom(most)[0]) : null, order });
    this.racks.push(rack);
    this.newRacks.push(rack);
  }
  /** By its name, and then without the word 'rack'. Of several with one name, the one in the right room. */
  private findRack(name: string, room: string): Rack | undefined {
    const hits = this.racks.filter((r) => nameKey(r.name) === nameKey(name));
    const all = hits.length ? hits : this.racks.filter((r) => plainRack(name) && plainRack(r.name) === plainRack(name));
    return all.find((r) => room && key(this.roomName(r.roomId)) === key(room)) ?? all[0];
  }
  private roomName = (id: string | null): string => [...this.site.rooms, ...this.newRooms].find((r) => r.id === id)?.name ?? '';

  /** The rack a row names, if it names one: 'Main rack, unit 12', or a Rack column of its own. */
  private rackIn({ where: { place, room, rack, u }, ours }: Said): (RackUnit & { known: Rack | undefined }) | null {
    for (const words of [rack, place]) {
      if (!words) continue;
      const [, name, one, two, face] = UNIT.exec(words) ?? [];
      const [, before, bare] = name ? [] : BARE_UNIT.exec(words) ?? [];
      if (before && this.findRack(before, room) && !this.findRack(words, room)) return { name: before, u: Number(bare), side: null, known: this.findRack(before, room) };
      const unit = one ? Math.min(Number(one), Number(two ?? one)) : u;
      const known = this.findRack(name ?? words, room);
      // Our own list always says so when something faces out of the back. On a set of shelves everything faces the room.
      const side = face ? (/front/i.test(face) ? 'front' : 'rear') : ours && known && known.kind !== 'shelf' ? 'front' : null;
      if (known) return { name: known.name, u: unit, side, known };
      if (words === rack || (name && (ours || RACKISH.test(name)) && !this.rooms.has(nameKey(name)))) return { name: cut(name ?? words, 120), u: unit, side, known: undefined };
    }
    return null;
  }
  /** Takes a room off the front of a place. A 'room' is out of a column that holds nothing else, and the words of one of 'ours' are always 'Room, spot'. */
  private splitRoom(words: string, from: 'room' | 'place' | 'ours' = 'room'): [string, string] {
    const known = this.byLength.find((r) => nameKey(words) === nameKey(r.name) || words.toLowerCase().startsWith(`${r.name.toLowerCase()},`));
    if (known) return [known.name, nameKey(words) === nameKey(known.name) ? '' : words.slice(known.name.length + 1).trim()];
    const [first, rest] = [words.split(',')[0].trim(), words.slice(words.split(',')[0].length + 1).trim()];
    const isRoom = from === 'room' || (!SPOT.test(first) && (from === 'ours' ? both(first, rest) === words : !this.isVague));
    return first && first.length <= 120 && isRoom ? [first, rest] : ['', words];
  }

  /** What a row says about where something is, or null when it doesn't. */
  read(said: Said): Meant | null {
    if (!this.known.has(said)) this.known.set(said, this.understand(said));
    return this.known.get(said) as Meant | null;
  }
  private understand(said: Said): Meant | null {
    const { place, room, rack, u } = said.where;
    const at = this.rackIn(said);
    if (at?.known) return { rack: at.known, u: at.u, side: at.side };
    // Without a column for racks, the place was the rack and nothing else.
    const isRack = !!at && !rack;
    const [named, spot] = room ? [room, isRack ? '' : place] : isRack || !place ? ['', ''] : this.splitRoom(place, said.ours ? 'ours' : 'place');
    const words = both(spot, at ? (said.ours ? place : unitWords(at)) : u ? `unit ${u}` : '');
    if (!named && !words) return null;
    // The spot can start with the room as well when that has a column of its own.
    const rest = named && words.toLowerCase().startsWith(`${named.toLowerCase()},`) ? words.slice(named.length + 1) : words;
    return { rack: null, room: cut(named, 120), spot: cut(rest, 160), missing: at && { name: at.name, u: at.u, side: at.side } };
  }
  wordsOf = (m: Meant): string => (m.rack ? unitWords({ name: m.rack.name, u: m.u, side: m.side }) : both(m.room, m.spot));

  /** The room called this, made if there isn't one yet. null when it has no name, or there is no room for another. */
  roomId(name: string): string | null {
    if (!name) return null;
    const known = this.rooms.get(nameKey(name));
    if (known) return known.id;
    if (this.site.rooms.length + this.newRooms.length >= MOST_ROOMS) return null;
    const room = makeRoom(cut(name, 120));
    this.rooms.set(nameKey(name), room);
    this.newRooms.push(room);
    return room.id;
  }
  /** Somewhere out in the building. For something in a rack that can't go in it, that is the same room, with the rest in words. */
  outside(m: Meant): Place {
    if (m.rack) return { type: 'room', roomId: m.rack.roomId, spot: cut(this.wordsOf(m), 160) };
    const roomId = this.roomId(m.room);
    return { type: 'room', roomId, spot: cut(roomId ? m.spot : this.wordsOf(m), 160) };
  }
  roomOf = (p: Place): string => (p.type === 'room' ? this.roomName(p.roomId) : '');

  /** How what a row says compares with where something is. In a list that isn't ours, saying less than the record does is no difference. */
  compare(d: Device, said: Said): 'same' | 'blank' | 'differs' | null {
    const m = this.read(said);
    if (!m) return null;
    const { ours } = said;
    const now = whereIs(this.site, d, true);
    if (ours && said.where.place === now && !(m.rack && this.newRacks.includes(m.rack))) return 'same';
    const [words, room, spot] = [this.wordsOf(m), m.rack ? '' : m.room, m.rack ? '' : m.spot].map(nameKey);
    if (d.place.type === 'rack') {
      const { rackId, u, side } = d.place;
      if (m.rack) return m.rack.id === rackId && (!m.side || m.side === side) && (m.u === u || (!ours && (!m.u || (m.u > u && m.u < u + unitsHigh(templateOf(this.site, d)))))) ? 'same' : 'differs';
      const rack = this.site.racks.find((r) => r.id === rackId);
      const around = [rack?.name ?? '', this.roomName(rack?.roomId ?? null)].map(nameKey);
      return !ours && [room, spot].every((x) => !x || around.includes(x)) ? 'same' : 'differs';
    }
    const [hereRoom, here] = [this.roomName(d.place.roomId), d.place.spot].map(nameKey);
    if (!hereRoom && !here) return 'blank';
    if (m.rack) {
      // Put beside its rack before, because it didn't fit or nobody had drawn the rack yet.
      if (here === words) return m.u ? 'blank' : 'same';
      return !here && d.place.roomId === m.rack.roomId ? 'blank' : 'differs';
    }
    if (room === hereRoom && spot === here) return 'same';
    if (room === hereRoom && !here) return 'blank';
    if (!hereRoom && room === here) return spot ? 'differs' : 'blank';
    return !ours && ((room === hereRoom && !spot) || words === here || (!room && spot === hereRoom)) ? 'same' : 'differs';
  }
}
