// Going back on a change. Other people may have been at the same things since, and what they did is theirs: that stays, and we say so.
import { describeEnd, lookup } from '../../shared/lookup.ts';
import { EMPTY_NOTE } from '../../shared/make.ts';
import { OpError, applyOps } from '../../shared/ops.ts';
import type { PastChange } from '../../shared/past-change.ts';
import type { Activity, Op, Site } from '../../shared/schema.ts';
import { count, listOf } from '../../shared/words.ts';
import type { Mine } from './open-record.ts';
import { same } from './same.ts';

/** Something I did and can undo, or undid and can do again. A very long one goes to the server in parts. `at` keeps steps in order, and `lost` counts photos that are gone for good. */
export type Step = { label: string; parts: Mine[]; at: number; lost?: number };
export type WayBack = {
  ops: Op[];
  /** What somebody has changed or removed since, by name. It stays as it is. */
  changed: string[];
  removed: string[];
  /** Why something couldn't go back where it was, in whole sentences. */
  misfits: string[];
  /** Photos whose pictures have been cleared away. */
  lost: number;
};

/** A change from the history, whoever made it, as a step to go back on. */
export const pastStep = (a: Activity, { undo, left, lost }: PastChange): Step => ({ label: a.text, parts: [{ id: '', ops: [], undo, after: left, version: a.version, fits: true }], at: 0, lost });

type What = 'room' | 'rack' | 'device' | 'cable' | 'photo';
type Fields = Record<string, unknown>;

const find = (site: Site, what: What, id: string) => (what === 'photo' ? site.photos.find((p) => p.id === id) : lookup(site)[what].get(id));

function nameOf(site: Site, what: What, id: string): string {
  if (what === 'photo') return 'the photo';
  if (what !== 'cable') return lookup(site)[what].get(id)?.name ?? '';
  const c = lookup(site).cable.get(id);
  return c ? `the cable from ${describeEnd(site, c.a)} to ${describeEnd(site, c.b)}` : '';
}

/** What would go together with this, or lose its place. */
function restingOn(site: Site, what: What, id: string): string[] {
  const l = lookup(site);
  const photos = site.photos.filter(({ on }) => (what === 'device' ? 'deviceId' in on && on.deviceId === id : what === 'rack' ? 'rackId' in on && on.rackId === id : what === 'cable' && 'cableId' in on && on.cableId === id));
  const others = what === 'device' ? l.cablesOf.get(id) ?? [] : what === 'rack' ? l.inRack.get(id) ?? []
    : what === 'room' ? [...site.racks.filter((r) => r.roomId === id), ...site.devices.filter((d) => d.place.type === 'room' && d.place.roomId === id)] : [];
  return [...photos, ...others].map((x) => x.id);
}

/** What it takes to go back on a step, given how the record is by now. */
export function wayBack(step: Step, now: Site): WayBack {
  const was = step.parts.at(-1)!.after;
  const way: WayBack = { ops: [], changed: [], removed: [], misfits: [], lost: step.lost ?? 0 };
  /** Named last, by what they are called once this is done. */
  const changed: ((site: Site) => string)[] = [];
  /** Fields that the list has put back so far, and things it has taken away or moved. */
  const set = new Map<string, unknown>();
  const away = new Set<string>();

  /** Keeps the fields that are still the way I left them. */
  const trim = <T extends object>(key: string, patch: T, is: object, left: object, name: (site: Site) => string): T | null => {
    const keep: Fields = {};
    for (const [k, v] of Object.entries(patch)) {
      const field = `${key}.${k}`;
      const value = set.has(field) ? set.get(field) : (is as Fields)[k];
      if (same(value, v)) continue;
      if (!set.has(field) && !same(value, (left as Fields)[k])) { changed.push(name); continue; }
      set.set(field, v);
      keep[k] = v;
    }
    return Object.keys(keep).length ? keep as T : null;
  };

  const update = <O extends Extract<Op, { id: string; patch: object }>>(op: O, what: What): O | null => {
    const [is, left] = [find(now, what, op.id), find(was, what, op.id)];
    if (!left) return op; // not there either once I was done, so this list has just brought it back
    if (!is) { way.removed.push(nameOf(was, what, op.id)); return null; }
    const patch = trim(op.id, op.patch, is, left, (s) => nameOf(s, what, op.id));
    if (patch && ('place' in patch || 'roomId' in patch)) away.add(op.id);
    return patch && { ...op, patch };
  };
  const add = (op: Op, what: What, id: string): Op | null => (find(now, what, id) && !away.has(id) ? null : op); // or somebody was quicker
  const remove = (op: Extract<Op, { id: string }>, what: What): Op | null => {
    const [is, left] = [find(now, what, op.id), find(was, what, op.id)];
    if (!is) return null;
    if (!same(is, left) || restingOn(now, what, op.id).some((id) => !away.has(id))) { changed.push((s) => nameOf(s, what, op.id)); return null; }
    away.add(op.id);
    return op;
  };
  const trimmed = (op: Op): Op | null => {
    switch (op.op) {
      case 'site.update': { const patch = trim('site', op.patch, now, was, () => 'the site’s details'); return patch && { ...op, patch }; }
      case 'template.put': return trim('templates', { [op.template.id]: op.template }, now.templates, was.templates, () => `${op.template.maker} ${op.template.model}`.trim()) && op;
      case 'port.update': {
        const [is, left] = [now, was].map((s) => lookup(s).device.get(op.deviceId));
        if (!left) return op;
        if (!is) { way.removed.push(left.name); return null; }
        const name = (s: Site) => describeEnd(s, { type: 'port', deviceId: op.deviceId, portId: op.portId, side: 'front' });
        const patch = trim(`${op.deviceId}/${op.portId}`, op.patch, is.ports[op.portId] ?? EMPTY_NOTE, left.ports[op.portId] ?? EMPTY_NOTE, name);
        return patch && { ...op, patch };
      }
      case 'room.update': return update(op, 'room');
      case 'rack.update': return update(op, 'rack');
      case 'device.update': return update(op, 'device');
      case 'cable.update': return update(op, 'cable');
      case 'photo.update': return update(op, 'photo');
      case 'room.add': return add(op, 'room', op.room.id);
      case 'rack.add': return add(op, 'rack', op.rack.id);
      case 'device.add': return add(op, 'device', op.device.id);
      case 'cable.add': return add(op, 'cable', op.cable.id);
      case 'photo.add': return add(op, 'photo', op.photo.id);
      case 'room.remove': return remove(op, 'room');
      case 'rack.remove': return remove(op, 'rack');
      case 'device.remove': return remove(op, 'device');
      case 'cable.remove': return remove(op, 'cable');
      case 'photo.remove': return remove(op, 'photo');
    }
  };

  let rest = step.parts.toReversed().flatMap((p) => p.undo).flatMap((op) => trimmed(op) ?? []);
  let site = now;
  // What no longer fits is left out, such as a cable whose jack is in use again, and the rest goes ahead.
  while (rest.length) {
    const done = attempt(site, rest);
    if (!(done instanceof OpError)) { way.ops.push(...rest); site = done; break; }
    const good = rest.slice(0, done.index);
    way.ops.push(...good);
    if (good.length) site = applyOps(site, good).site;
    const other = elsewhere(site, rest[done.index]);
    way.misfits.push(other && 'device' in other ? `${done.message} ${other.device.name} is back, but not where it was.` : done.message);
    rest = [...(other ? [other] : []), ...rest.slice(done.index + 1)];
  }
  way.changed = changed.map((name) => name(site));
  return way;
}

/** The record with these done, or what is wrong with the first that can't be. */
function attempt(site: Site, ops: Op[]): Site | OpError {
  try { return applyOps(site, ops).site; } catch (e) { if (e instanceof OpError) return e; throw e; }
}

/** A second best for something that can't go back where it was: gear whose place in the rack is taken goes beside it, so that nothing is lost. */
function elsewhere(site: Site, op: Op): Op | null {
  if (op.op === 'rack.add' && op.rack.roomId) return { ...op, rack: { ...op.rack, roomId: null } };
  if (op.op === 'device.update' && op.patch.place) {
    const { place: _, ...patch } = op.patch;
    return Object.keys(patch).length ? { ...op, patch } : null;
  }
  if (op.op !== 'device.add') return null;
  const { place } = op.device;
  if (place.type === 'room') return place.roomId ? { ...op, device: { ...op.device, place: { ...place, roomId: null } } } : null;
  const rack = lookup(site).rack.get(place.rackId);
  return { ...op, device: { ...op.device, place: { type: 'room', roomId: rack?.roomId ?? null, spot: rack ? `Was in ${rack.name}`.slice(0, 160) : '' } } };
}

/** Why some of it can't be done, in whole sentences. Nothing when all of it can. */
export function whyNotAll(way: WayBack): string {
  const reasons: string[] = [...way.misfits.slice(0, 1)];
  if (way.misfits.length > 1) reasons.push(`${count(way.misfits.length - 1, 'other thing')} didn’t fit either.`);
  const changed = [...new Set(way.changed)];
  const removed = [...new Set(way.removed)];
  if (changed.length) reasons.unshift(`${startOf(listOf(changed))} ${changed.length === 1 ? 'has been changed since, so that stays as it is' : 'have been changed since, so those stay as they are'}.`);
  if (removed.length) reasons.push(`${startOf(listOf(removed))} ${removed.length === 1 ? 'has' : 'have'} been removed since.`);
  if (way.lost) reasons.push(`${count(way.lost, 'photo')} can’t come back, because Farend only keeps a removed photo for a week.`);
  return reasons.join(' ');
}
/** What to say about it: that it is done, how much of it, or why it can't be. `again` is for doing something once more. */
export function wayBackWords(step: Step, way: WayBack, again: boolean): { text: string; isAll: boolean } {
  const [did, done] = again ? ['Done again', 'done again'] : ['Undone', 'undone'];
  const why = whyNotAll(way);
  if (!why) return { isAll: true, text: way.ops.length ? `${did}: ${step.label.charAt(0).toLowerCase()}${step.label.slice(1)}` : `That has already been ${done}.` };
  return { isAll: false, text: `${way.ops.length ? `${did}, but not all of it.` : `That can’t be ${done} any more.`} ${why}` };
}
/** Our own words get a capital at the start of a sentence. A name stays as it was typed. */
const startOf = (text: string): string => text.replace(/^the /, 'The ');
