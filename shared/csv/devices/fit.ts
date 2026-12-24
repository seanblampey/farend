// Finding room in the racks, for what moves and for what is new.
import { unitsHigh } from '../../lookup.ts';
import { RACK_WIDTH } from '../../make.ts';
import { OpError, whyNot } from '../../ops.ts';
import type { Device, Place, Rack, Template } from '../../schema.ts';

type RackPlace = Extract<Place, { type: 'rack' }>;
type Side = RackPlace['side'];
/** `n` is the row that asks for it, and `device` is as it will be, except for its place. */
export type Move = { n: number; device: Device; rack: Rack; u: number; side: Side };
/** Small gear is kept this far from the rails and from its neighbour, in mm. The same as when it is put on a shelf by hand. */
const [EDGE, GAP] = [24, 12];

/** The racks as they are after everything that has gone in or out so far. */
export class Fitting {
  private inRack = new Map<string, Device[]>();
  private templates: Record<string, Template>;

  constructor(devices: Device[], templates: Record<string, Template>) {
    this.templates = templates;
    for (const d of devices) this.put(d);
  }
  private near = (rackId: string): Device[] => this.inRack.get(rackId) ?? [];
  put(d: Device): void { if (d.place.type === 'rack') this.inRack.set(d.place.rackId, [...this.near(d.place.rackId).filter((x) => x.id !== d.id), d]); }
  take(d: Device): void { if (d.place.type === 'rack') this.inRack.set(d.place.rackId, this.near(d.place.rackId).filter((x) => x.id !== d.id)); }
  /** Why something can't be where it is asking to be. `t` is for a drawing that isn't in the site yet. */
  why(d: Device, rack: Rack, t?: Template): OpError | null { return whyNot({ racks: [rack], devices: this.near(rack.id), templates: t ? { ...this.templates, [t.id]: t } : this.templates }, d); }

  /** How far from the left something could go. Gear that bolts in fills the whole width, and the rest goes beside what is on the shelf already. */
  private offsets(d: Device, rack: Rack, u: number, side: Side): number[] {
    const t = this.templates[d.templateId];
    if (t.form === 'rack') return [0];
    const high = unitsHigh(t);
    const beside = this.near(rack.id).flatMap((x) => {
      const it = this.templates[x.templateId];
      const p = x.place as RackPlace;
      return x.id !== d.id && it.form !== 'rack' && p.side === side && p.u < u + high && p.u + unitsHigh(it) > u ? [{ from: p.offset, to: p.offset + it.width }] : [];
    }).sort((a, b) => a.from - b.from);
    const found: number[] = [];
    let from = 0;
    for (const next of [...beside, { from: RACK_WIDTH[rack.inches] - 20, to: Infinity }]) {
      const room = next.from - from - t.width;
      if (room >= 0) found.push(Math.round((from ? from + Math.min(GAP, room) : Math.min(EDGE, room)) * 10) / 10);
      from = Math.max(from, next.to);
    }
    return found.length ? found : [EDGE];
  }

  /** The place for something at a unit, or why it can't go there. */
  spotFor({ device, rack, u, side }: Move): Place | OpError {
    let why: OpError | null = null;
    for (const offset of this.offsets(device, rack, u, side)) {
      const place: Place = { type: 'rack', rackId: rack.id, u, offset, side };
      const wrong = this.why({ ...device, place }, rack);
      if (!wrong) return place;
      why ??= wrong;
    }
    return why as OpError;
  }

  /**
   * Moves things into their new units. What is in the way may be moving as well, so first it is worked out where everything ends up,
   * and then something is lifted out for a moment where two things are after each other's place.
   */
  move(moves: Move[]): { steps: Device[]; stuck: { move: Move; why: OpError }[] } {
    let going = moves;
    const stuck: { move: Move; why: OpError }[] = [];
    let ends: { move: Move; device: Device }[] = [];
    for (let again = true; again;) {
      again = false;
      const end = new Fitting([...this.inRack.values()].flat(), this.templates);
      for (const m of going) end.take(m.device);
      ends = [];
      for (const m of going) {
        const place = end.spotFor(m);
        // It stays where it was, so everything else has to go round it.
        if (place instanceof OpError) { stuck.push({ move: m, why: place }); again = true; } else { const device = { ...m.device, place }; end.put(device); ends.push({ move: m, device }); }
      }
      going = ends.map((e) => e.move);
    }
    const steps: Device[] = [];
    const go = (d: Device, from: Device): void => { this.take(from); this.put(d); steps.push(d); };
    let left = ends;
    while (left.length) {
      const blocked = left.filter(({ move, device }) => { if (this.why(device, move.rack)) return true; go(device, move.device); return false; });
      if (blocked.length === left.length) {
        // Out of its rack it is in nobody's way, and it goes back in as soon as its new place is free.
        const i = blocked.findIndex((x) => x.move.device.place.type === 'rack');
        const { move } = blocked[i];
        const lifted: Device = { ...move.device, place: { type: 'room', roomId: move.rack.roomId, spot: '' } };
        go(lifted, move.device);
        blocked[i] = { ...blocked[i], move: { ...move, device: lifted } };
      }
      left = blocked;
    }
    return { steps, stuck };
  }
}
