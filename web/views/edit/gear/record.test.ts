import { expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { GENERIC } from '../../../../shared/library/generic.ts';
import { applyOps } from '../../../../shared/ops.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { makeCable, makeRoom, portEnd } from '../../../../shared/make.ts';
import type { Template } from '../../../../shared/schema.ts';
import { draftOf, newDraft, readDraft, readField, watchFrom } from './draft.ts';
import { placeNow, startPlace } from './place.ts';
import { sayAdded, sayEdit, toAdd, toEdit, without, type Form } from './record.ts';
import { spotsIn } from './spots.ts';

const site = demoSite();
const type = (id: string): Template => GENERIC.find((t) => t.id === id)!;
const device = (id: string) => lookup(site).device.get(id)!;
const adding = (id: string, name: string, p: Partial<Form['draft']> = {}): Form => {
  const t = type(id);
  return { t, choice: startPlace(site, t), draft: { ...newDraft(t), name, ...p }, slips: {} };
};
const editing = (id: string, p: Partial<Form['draft']> = {}): Form => {
  const d = device(id);
  const t = site.templates[d.templateId];
  return { t, choice: placeNow(site, d, t), draft: { ...draftOf(d), ...p }, slips: {} };
};
const opsOf = (r: ReturnType<typeof toAdd>) => { if (r.slips) throw new Error(JSON.stringify(r.slips)); return r.ops; };

test('a new switch goes in with its tidied address, watched from the start', () => {
  const ops = opsOf(toAdd(site, adding('gen-switch-24-poe', ' Bar switch ', { ip: 'http://10.20.0.9/', mac: '0000.5E00.53AA' }), 'd_new'));
  const made = lookup(applyOps(site, ops).site).device.get('d_new');
  expect(made).toMatchObject({ name: 'Bar switch', ip: '10.20.0.9', mac: '00:00:5e:00:53:aa', watch: true, status: 'confirmed', kind: 'switch', place: { type: 'rack', rackId: 'rack-main', u: 18 } });
});

test('a type the site has never used goes in first', () => {
  const t = GENERIC.find((x) => !site.templates[x.id] && x.form === 'rack')!;
  const ops = opsOf(toAdd(site, adding(t.id, 'Something new'), 'd_new'));
  expect(ops.map((o) => o.op)).toEqual(['template.put', 'device.add']);
});

test('the message says so when a shelf went in as well', () => {
  const says = (form: Form): string => { const r = toAdd(site, form, 'd_new'); if (r.slips) throw new Error(JSON.stringify(r.slips)); return sayAdded(r); };
  expect(says(adding('gen-switch-24-poe', 'Bar switch'))).toBe('Bar switch added to the record');
  const small = adding('gen-modem-fiber', 'Internet box');
  const bare = spotsIn(site, 'rack-main', small.t, 'front').find((x) => x.bare)!;
  small.choice = { ...small.choice, where: 'rack', rackId: 'rack-main', at: { u: bare.u, offset: bare.offset }, shelf: true };
  expect(says(small)).toBe('Internet box added to the record, on a new shelf');
  expect(says({ ...small, choice: { ...small.choice, shelf: false } })).toBe('Internet box added to the record');
  expect(says(adding('gen-shelf-1u', 'Shelf for the till'))).toBe('Shelf for the till added to the record');
});

test('and when something small moves into a rack', () => {
  const says = (form: Form, id: string): string => { const r = toEdit(site, form, device(id)); if (r.slips) throw new Error(JSON.stringify(r.slips)); return sayEdit(site, r.ops); };
  const player = editing('music');
  const bare = spotsIn(site, 'rack-main', player.t, 'front').find((x) => x.bare)!;
  player.choice = { ...player.choice, where: 'rack', rackId: 'rack-main', at: { u: bare.u, offset: bare.offset }, shelf: true };
  expect(says(player, 'music')).toBe(`Moved Music player to unit ${bare.u} of Main rack, on a new shelf`);
  expect(says({ ...player, choice: { ...player.choice, shelf: false } }, 'music')).toBe(`Moved Music player to unit ${bare.u} of Main rack`);
  expect(says(editing('music', { ip: '10.20.0.99' }), 'music')).toBe('Set the address of Music player to 10.20.0.99');
});

test('a room named on the spot is added with the device', () => {
  const form = adding('gen-camera', 'Shed camera');
  form.choice = { ...form.choice, where: 'room', room: makeRoom('Shed', 'r_shed'), spot: ' Over the door ' };
  const after = applyOps(site, opsOf(toAdd(site, form, 'd_new'))).site;
  expect(after.rooms.at(-1)).toEqual({ id: 'r_shed', name: 'Shed' });
  expect(lookup(after).device.get('d_new')?.place).toEqual({ type: 'room', roomId: 'r_shed', spot: 'Over the door' });
});

test('says what to fix beside each field, all at once', () => {
  const form = adding('gen-camera', '  ', { ip: '10.20.0.400', mac: 'nope', link: 'not a page' });
  form.choice = { ...form.choice, where: 'rack', at: null };
  const { slips } = toAdd(site, form, 'd_new');
  expect(Object.keys(slips ?? {}).sort()).toEqual(['ip', 'link', 'mac', 'name', 'place']);
});

test('the cable a switch has proved goes in with it, unless the socket was taken in the meantime', () => {
  const lead = (port: string) => makeCable({ a: portEnd('core', port), b: portEnd('d_new', 'lan-1') });
  expect(opsOf(toAdd(site, adding('gen-camera', 'Shed camera'), 'd_new', lead('lan-19'))).map((o) => o.op)).toEqual(['device.add', 'cable.add']);
  expect(opsOf(toAdd(site, adding('gen-camera', 'Shed camera'), 'd_new', lead('lan-1'))).map((o) => o.op)).toEqual(['device.add']);
});

test('editing sends only what changed', () => {
  expect(opsOf(toEdit(site, editing('core'), device('core')))).toEqual([]);
  expect(opsOf(toEdit(site, editing('core', { name: 'Core switch ', serial: 'ABC-1' }), device('core')))).toEqual([{ op: 'device.update', id: 'core', patch: { serial: 'ABC-1' } }]);
});

test('changing the type is refused beside the equipment while cables would be left hanging', () => {
  const form = { ...editing('core'), t: type('gen-switch-8') };
  form.choice = placeNow(site, device('core'), form.t);
  const { slips } = toEdit(site, form, device('core'));
  expect(slips?.equipment).toMatch(/would have nowhere to plug in/);
  const free = editing('printer');
  const other = GENERIC.find((x) => x.kind === 'printer' && x.id !== free.t.id) ?? type('gen-computer');
  expect(opsOf(toEdit(site, { ...free, t: other }, device('printer'))).at(-1)).toMatchObject({ op: 'device.update', patch: { templateId: other.id } });
});

test('a patch panel with cables on its back can’t be called something else', () => {
  expect(toEdit(site, editing('panel-a', { kind: 'switch' }), device('panel-a')).slips?.kind).toMatch(/punched down/);
});

test('a device on its way to the server does not block itself', () => {
  const after = applyOps(site, opsOf(toAdd(site, adding('gen-switch-24-poe', 'Bar switch'), 'd_new'))).site;
  expect(without(after, 'd_new').devices).toHaveLength(site.devices.length);
  expect(without(site, 'd_new')).toBe(site);
});

test('fields are tidied as they are left, and notes are left alone', () => {
  expect(readField('mac', '00-00-5E-00-53-01')).toEqual({ value: '00:00:5e:00:53:01', error: undefined });
  expect(readField('serial', ' A1 ').value).toBe('A1');
  expect(readField('notes', ' two\n').value).toBe(' two\n');
  expect(readDraft(draftOf(device('core'))).slips).toEqual({});
});

test('gear that should always be on is watched from the start, if it can answer at all', () => {
  expect([watchFrom('switch', type('gen-switch-24')), watchFrom('laptop', type('gen-laptop')), watchFrom('pdu', type('gen-pdu-1u'))]).toEqual([true, false, false]);
});
