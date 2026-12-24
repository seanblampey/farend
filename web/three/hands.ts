// Moving equipment about and pulling a cable from one jack to another. Both only show what would happen and report it;
// the site changes when the page says so.
import type { BufferGeometry } from 'three';
import { usualColour, whyNotConnect, whyTaken } from '../../shared/joins.ts';
import { lookup } from '../../shared/lookup.ts';
import type { CableKind, PortKind, Site } from '../../shared/schema.ts';
import { LOOSE, cableName, deviceName, type Built } from './build.ts';
import { length, soften } from './curve.ts';
import { tubes } from './geo/cables.ts';
import { Parts } from './geo/parts.ts';
import { REACH, plugFor } from './geo/plugs.ts';
import { isCovered, unitBox, type DeviceSpot, type PortSpot } from './layout.ts';
import type { Marked } from './marks.ts';
import type { Objects } from './objects.ts';
import { thickOf } from './palette.ts';
import { hitPlane, type Ray } from './pick.ts';
import { Ink, type Print } from './print.ts';
import { holdOf, landing, type Landing } from './snap.ts';
import type { Jack3D } from './types.ts';
import { add, box, clamp, distance, join, mix3, mul, sub, type V3 } from './vec.ts';

/** How far a device is drawn out of the rack while it is being carried, in millimetres. */
const OUT = 95;
/** How long a device waits where it was dropped for the record to catch up, in milliseconds. */
const PATIENCE = 900;

/** A device being carried. It glides to each place it could go, and home again if it can't stay. */
export class Carry {
  readonly d: DeviceSpot;
  landing: Landing;
  private site: Site;
  private built: Built;
  private hold: { x: number; y: number };
  private n: number;
  private cables: number[];
  private at: V3 = [0, 0, 0];
  private goal: V3 = [0, 0, OUT];
  /** When to give up waiting and go home. null while it is still in hand. */
  private until: number | null = null;

  static start(built: Built, deviceId: string, ray: Ray): Carry | null {
    const d = built.layout.devices.get(deviceId);
    const hold = d && holdOf(ray, d);
    const here = d && hold && landing(built.site, built.layout, d, hold, ray);
    return here ? new Carry(built, d, hold, here) : null;
  }
  private constructor(built: Built, d: DeviceSpot, hold: { x: number; y: number }, here: Landing) {
    this.built = built; this.site = built.site; this.d = d; this.hold = hold; this.landing = here;
    const { objects } = built;
    this.n = objects.id(deviceName(d.device.id));
    this.cables = (lookup(this.site).cablesOf.get(d.device.id) ?? []).flatMap((c) => { const n = objects.find(cableName(c.id)); return n === undefined ? [] : [n]; });
    // Its leads would have to stretch, so they are left out until it is back in a rack.
    for (const c of this.cables) objects.set(c, 'hidden', 1);
    objects.set(this.n, 'covered', 0);
    this.goal = [0, 0, OUT * d.face];
  }

  /** Returns true when it would now land somewhere else. */
  over(ray: Ray): boolean {
    const now = landing(this.site, this.built.layout, this.d, this.hold, ray);
    if (!now) return false;
    const same = now.rackId === this.landing.rackId && now.u === this.landing.u && now.offset === this.landing.offset;
    this.landing = now;
    this.goal = add(sub(now.spot.at, this.d.at), [0, 0, OUT * this.d.face]);
    return !same;
  }
  /** Lets go. It slides in where it is if it may, and otherwise goes back. */
  drop(stay: boolean, now: number): void {
    const { rackId, u, offset, spot } = this.landing;
    const p = this.d.device.place;
    const moved = p.type === 'rack' && (p.rackId !== rackId || p.u !== u || p.offset !== offset);
    this.goal = stay && moved ? sub(spot.at, this.d.at) : [0, 0, 0];
    this.until = stay && moved ? now + PATIENCE : now;
  }

  /** The place it would go, outlined. */
  marks(): Marked[] {
    if (this.until !== null) return [];
    const { spot, ok, rackId, u } = this.landing;
    const rack = this.built.layout.rack.get(rackId);
    const { min, max } = rack && this.d.template.form === 'rack' ? join(unitBox(rack, u), unitBox(rack, u + Math.max(1, this.d.template.units) - 1)) : spot.box;
    return [{ box: box([min[0], min[1], spot.at[2] - 2], [max[0], max[1], spot.at[2] + 2]), mark: ok ? 2 : 3 }];
  }

  /** Returns 'moving', 'waiting' for the record, or 'done' once it is home again. */
  step(now: number, seconds: number): 'moving' | 'waiting' | 'done' {
    const { objects } = this.built;
    if (this.until !== null && now >= this.until) this.goal = [0, 0, 0];
    objects.set(this.n, 'mark', this.until === null && !this.landing.ok ? 3 : 0);
    objects.set(this.n, 'quiet', this.until === null && !this.landing.ok ? 0.8 : 0);
    const left = distance(this.at, this.goal);
    if (left < 0.05) {
      this.at = this.goal;
      this.put();
      if (this.until === null) return 'waiting';
      if (now < this.until) return 'waiting';
      this.release();
      return 'done';
    }
    this.at = mix3(this.at, this.goal, 1 - Math.exp(-19 * seconds));
    this.put();
    return 'moving';
  }
  private put(): void { (['x', 'y', 'z'] as const).forEach((k, i) => this.built.objects.set(this.n, k, this.at[i])); }
  get held(): boolean { return this.until === null; }
  /** Puts everything back as it was, at once. */
  release(): void {
    this.at = [0, 0, 0]; this.put();
    const { objects } = this.built;
    objects.set(this.n, 'mark', 0); objects.set(this.n, 'quiet', 0); objects.set(this.n, 'covered', isCovered(this.built.layout, this.d) ? this.d.face : 0);
    for (const c of this.cables) objects.set(c, 'hidden', 0);
  }
}

const refOf = (p: PortSpot): Jack3D => ({ deviceId: p.deviceId, portId: p.portId, side: p.side });
/** The line a loose lead hangs in between two places. */
export function hang(from: V3, out: 1 | -1, to: V3, toOut: 1 | -1 | 0): V3[] {
  const far = distance(from, to);
  const lead = Math.min(46, 16 + far * 0.2);
  const a = add(from, [0, 0, out * lead]);
  const b: V3 = toOut ? add(to, [0, 0, toOut * lead]) : add(to, [0, -10, 0]);
  const low = mix3(a, b, 0.5);
  low[1] = Math.min(a[1], b[1]) - Math.min(130, 24 + far * 0.2); low[2] += out * 14;
  // One end nearly above the other leaves no room to hang between them, so the lead makes a round loop out into the room.
  const stacked = clamp(1.3 - Math.abs(a[0] - b[0]) / 70, 0, 1);
  const wide = Math.max(46, far);
  const up: V3 = far > 1 ? mul(sub(from, to), 1 / far) : [0, 1, 0];
  const turn = (end: V3, side: 1 | -1): V3 => {
    const round = add(mix3(a, b, 0.5), [up[0] * side * wide / 2, up[1] * side * wide / 2 - 6, out * (wide * 0.42 + 26)]);
    return mix3(mix3(low, end, 0.16), round, stacked);
  };
  return soften([from, a, turn(a, 1), turn(b, -1), b, to], Math.min(34, 13 + far * 0.1), 4);
}

/** What sort of cable people plug into each kind of jack, for drawing the right plug while it is in the hand. */
const USUAL: Partial<Record<PortKind, CableKind>> = { sfp: 'dac', qsfp: 'dac', fiber: 'fiber-multi', coax: 'coax', rj11: 'phone', outlet: 'power', inlet: 'power', dc: 'power', usb: 'other', console: 'console' };

/** A cable being pulled out of a jack, with its other plug in hand. */
export class Lead {
  readonly from: PortSpot;
  to: PortSpot | null = null;
  private site: Site;
  private objects: Objects;
  private color: string;
  constructor(from: PortSpot, { site, objects }: Pick<Built, 'site' | 'objects'>, color: string) { this.from = from; this.site = site; this.objects = objects; this.color = color; }

  /** Holds it to a jack, or lets it hang from the pointer. Returns true when that is another place than before. */
  hold(to: PortSpot | null): boolean {
    const was = this.to;
    this.to = to && to.key !== this.from.key ? to : null;
    return this.to !== was;
  }
  /** Whether it can be plugged in here, or at all when it isn't held to anything. */
  get ok(): boolean { return (this.to ? whyNotConnect(this.site, this.from, this.to) : whyTaken(this.site, this.from)) === null; }

  /** Draws it from its jack to the other one, or to wherever the pointer is. */
  draw(ray: Ray, print: Print, sides: number): { cable: BufferGeometry; plugs: Parts } | null {
    const { from, to: jack } = this;
    const kind = USUAL[from.jack.kind] ?? 'cat6';
    const [plug, far] = [plugFor(from.jack.kind, kind, from.side === 'back'), jack ? plugFor(jack.jack.kind, kind, jack.side === 'back') : plugFor(from.jack.kind, kind, false)];
    const start = add(from.at, [0, 0, from.out * REACH[plug]]);
    const loose = hitPlane(ray, from.at[2] + from.out * 78);
    const end = jack ? add(jack.at, [0, 0, jack.out * REACH[far]]) : loose && loose.far < 8000 ? loose.at : null;
    if (!end) return null;
    const n = this.objects.id(LOOSE);
    const plugs = new Parts(new Ink(print));
    const tint = usualColour(kind) ?? this.color;
    plugs.repeat(`plug:${plug}`, { at: from.at, turn: from.out, flip: from.jack.flip, object: n, tint });
    // In the hand, the plug hangs where the pointer is and faces the rack.
    plugs.repeat(`plug:${far}`, jack ? { at: jack.at, turn: jack.out, flip: jack.jack.flip, object: n, tint, end: 1 } : { at: sub(end, [0, 0, from.out * REACH[far]]), turn: from.out, object: n, tint, end: 1 });
    const line = hang(start, from.out, end, jack ? jack.out : 0);
    const long = length(line);
    this.objects.set(n, 'length', long);
    this.objects.set(n, 'lamp', 1, true);
    return { cable: tubes([{ cable: { id: LOOSE, color: tint }, thick: thickOf(kind, [from.jack.kind, jack?.jack.kind]), line, length: long, ends: [true, true] }], () => n, sides).mesh, plugs };
  }
  get ends(): { from: Jack3D; to: Jack3D | null } { return { from: refOf(this.from), to: this.to && refOf(this.to) }; }
}
