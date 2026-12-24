// Turns a filled-in window into changes to the record, or says what has to be fixed first and beside which field.
import { movesTo, swapOps } from '../../../../shared/carry.ts';
import { canAnswer, lookup } from '../../../../shared/lookup.ts';
import { makeDevice } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import { describeOps } from '../../../../shared/ops.words.ts';
import type { Cable, Device, Op, Site, Template } from '../../../../shared/schema.ts';
import { fullName } from './catalogue.ts';
import { changes, tryOut } from './checks.ts';
import { draftOf, readDraft, type Draft, type Slips } from './draft.ts';
import { templateOps } from './groundwork.ts';
import { placeOps, toPlace, type Choice } from './place.ts';

/** Everything someone has said about one device so far. */
export type Form = { t: Template; choice: Choice; draft: Draft; slips: Slips };
export type Ready = { ops: Op[]; /** What it ended up being called. */ name: string; slips?: undefined } | { slips: Slips };

const NOWHERE = 'It has no place yet. Choose a rack with room for it, or put it in a room for now.';
const NO_RACKS = 'There are no racks yet. Add one, or put it in a room for now.';

/** A change shows at once, before the server has answered. While it is on its way the new device must not get in its own way. */
export const without = (site: Site, id: string): Site => (site.devices.some((d) => d.id === id) ? { ...site, devices: site.devices.filter((d) => d.id !== id) } : site);

function read(site: Site, { choice, draft }: Form) {
  const { values, slips } = readDraft(draft);
  const place = toPlace(choice);
  if (!place) slips.place = site.racks.length ? NOWHERE : NO_RACKS;
  return { values, slips, place };
}

/** Puts a new device in the record, with whatever has to be there first: its equipment type, its room or a shelf under it. */
export function toAdd(site: Site, form: Form, id: string, cable: Cable | null = null): Ready {
  const { values, slips, place } = read(site, form);
  if (!place || Object.keys(slips).length) return { slips };
  const { t, choice } = form;
  const device = makeDevice({ ...values, id, templateId: t.id, place, status: 'confirmed', watch: values.watch && canAnswer(values, t) });
  const ops: Op[] = [...templateOps(site, t), ...placeOps(site, choice, t), { op: 'device.add', device }, ...(cable ? [{ op: 'cable.add' as const, cable }] : [])];
  const no = tryOut(site, ops);
  if (no?.problem === 'port-busy' || no?.problem === 'no-such-port') return toAdd(site, form, id); // the socket has gone in the meantime, which is no reason to stop
  return no ? { slips: { place: no.message } } : { ops, name: values.name };
}

/** The shelf is a device of its own in every list, so whoever wonders where it came from has been told. */
export const sayAdded = ({ ops, name }: { ops: Op[]; name: string }): string => `${name} added to the record${ops.filter((o) => o.op === 'device.add').length > 1 ? ', on a new shelf' : ''}`;

/** Only what is different, so two people editing one device don't undo each other. No ops when nothing is. */
export function toEdit(site: Site, form: Form, before: Device): Ready {
  const { values, slips, place } = read(site, form);
  if (!place || Object.keys(slips).length) return { slips };
  const { t, choice } = form;
  const patch = changes({ ...draftOf(before), templateId: before.templateId, place: before.place }, { ...values, templateId: t.id, place });
  if (!Object.keys(patch).length) return { ops: [], name: before.name };
  const update: Op = { op: 'device.update', id: before.id, patch };
  const now = lookup(site).device.get(before.id) ?? before;
  const type = site.templates[t.id] ?? t; // the site's own copy, if it has one
  const ops: Op[] = [
    ...(patch.templateId ? templateOps(site, t) : []), ...(patch.place ? placeOps(site, choice, t, before.id) : []),
    ...(patch.templateId ? swapOps(site, now, type, movesTo(site, now, type), update) : [update]),
  ];
  const no = tryOut(site, ops);
  if (!no) return { ops, name: values.name };
  return { slips: { [no.problem === 'ports-in-use' ? (patch.templateId ? 'equipment' : 'kind') : 'place']: no.message } };
}

/** What the message says: what happened to the device, without the cables that came along. */
export function sayEdit(site: Site, ops: Op[]): string {
  const after = applyOps(site, ops).site;
  const main = ops.filter((o) => o.op === 'device.update');
  const [{ id, patch }] = main;
  const t = patch.templateId && !patch.name && !patch.place ? after.templates[patch.templateId] : null;
  return (t ? `Changed ${lookup(after).device.get(id)?.name} to ${fullName(t)}` : describeOps(site, after, main)) + (ops.some((o) => o.op === 'device.add') ? ', on a new shelf' : '');
}
