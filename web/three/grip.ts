// What is in someone's hand: a device being moved about, or a cable being pulled from one jack to another. It says what would
// happen and leaves the record alone.
import type { Built } from './build.ts';
import { sight } from './frame.ts';
import { Carry, Lead } from './hands.ts';
import type { Mark, Marked } from './marks.ts';
import { JACKET_YELLOW } from './palette.ts';
import { nearPort, pickAt, type Aim, type Reach, type Things } from './pick.ts';
import type { Events3D, Pick3D } from './types.ts';
import type { Viewer } from './viewer.ts';

/** How near a jack counts as on it: to start a cable, and to end one. Fingers get more. */
const NEAR: Record<'start' | 'end' | 'touch', Reach> = { start: { least: 22, past: 5 }, end: { least: 30, past: 8 }, touch: { least: 44, past: 10 } };
type Say = <K extends keyof Events3D>(event: K, value: Events3D[K]) => void;

export class Grip {
  private carry: Carry | null = null;
  private lead: Lead | null = null;
  /** Whether the page knows that a cable is being pulled. */
  private told = false;
  private built: Built | null = null;
  /** The colour of the cable being pulled, or null when they haven't picked one. */
  color: string | null = JACKET_YELLOW;
  private viewer: Viewer;
  private say: Say;
  /** Called when the outlines need doing again. */
  private changed: () => void;
  constructor(viewer: Viewer, say: Say, changed: () => void) { this.viewer = viewer; this.say = say; this.changed = changed; }

  /** Returns false when there is nothing here to take hold of. */
  grab(built: Built, mode: 'edit' | 'connect', aim: Aim, things: Things): boolean {
    this.clear(false);
    this.built = built;
    const ray = sight(aim.x, aim.y, aim.pose, aim.size, aim.pad);
    if (mode === 'connect') {
      const jack = nearPort(built.layout, ray, aim, Infinity, aim.touch ? NEAR.touch : NEAR.start, true);
      if (!jack) return false;
      this.lead = new Lead(jack.it, built, this.color);
      this.drag(aim);
      return true;
    }
    const p = pickAt({ ...things, routes: [], spaces: false }, aim);
    this.carry = p?.type === 'device' || p?.type === 'port' ? Carry.start(built, p.deviceId, ray) : null;
    if (this.carry) this.changed();
    return this.carry !== null;
  }
  drag(aim: Aim): void {
    const { built, viewer, lead, carry } = this;
    if (!built) return;
    const ray = sight(aim.x, aim.y, aim.pose, aim.size, aim.pad);
    if (lead) {
      const news = lead.hold(nearPort(built.layout, ray, aim, Infinity, aim.touch ? NEAR.touch : NEAR.end, true)?.it ?? null);
      viewer.pull(lead.draw(ray, viewer.print, viewer.sides));
      if (news || !this.told) this.say('connect', { ...lead.ends, done: false });
      this.told = true;
      this.changed();
    } else if (carry?.over(ray)) { this.sayMove(carry, false); this.changed(); }
  }
  /** `keep` is false when the drag was called off. */
  drop(keep: boolean): void {
    const { lead, carry } = this;
    if (lead) {
      const { from, to } = lead.ends;
      this.clear(true);
      this.say('connect', { from, to: keep ? to : null, done: true });
    } else if (carry?.held) {
      const { ok } = carry.landing;
      if (keep) this.sayMove(carry, true);
      // Until the record catches up it waits where it was dropped, and then the new version of the site takes over.
      this.carry?.drop(keep && ok, performance.now());
      this.changed();
    }
  }
  private sayMove({ landing: l, d }: Carry, done: boolean): void { this.say('move', { deviceId: d.device.id, rackId: l.rackId, u: l.u, offset: l.offset, ok: l.ok, done }); }

  /** Lets go of everything at once. */
  clear(redraw: boolean): void {
    if (this.lead) { this.lead = null; this.told = false; this.viewer.pull(null); }
    if (this.carry) { this.carry.release(); this.carry = null; if (redraw) this.viewer.shade(); }
    if (redraw) this.changed();
  }
  /** Moves a carried device a little closer to where it is going. */
  step(t: number, seconds: number): 'moving' | 'waiting' | 'still' {
    const { carry, viewer } = this;
    if (!carry) return 'still';
    const state = carry.step(t, seconds);
    if (state === 'moving') { viewer.reshade(5); return 'moving'; }
    if (state === 'done') { this.carry = null; viewer.shade(); this.changed(); return 'moving'; }
    return carry.held ? 'still' : 'waiting';
  }

  /** The jacks at each end of the cable being pulled, in red when it can't go there. */
  get jacks(): { pick: Pick3D; mark: Mark }[] {
    const { lead } = this;
    if (!lead) return [];
    const { from, to } = lead.ends;
    const mark = lead.ok ? 2 : 3;
    return [from, to].flatMap((p) => (p ? [{ pick: { type: 'port' as const, ...p }, mark }] : []));
  }
  /** Where the device being carried would go. */
  get marks(): Marked[] { return this.carry?.marks() ?? []; }
  get carrying(): boolean { return this.carry !== null; }
}
