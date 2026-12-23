import { expect, test } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { GENERIC } from '../../../../shared/library/generic.ts';
import { applyOps } from '../../../../shared/ops.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { makeCable, makeRoom, portEnd } from '../../../../shared/make.ts';
import type { Template } from '../../../../shared/schema.ts';
import { draftOf, newDraft, onNetwork, readDraft, readField } from './draft.ts';
import { placeNow, startPlace } from './place.ts';
import { toAdd, toEdit, without, type Form } from './record.ts';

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

test('panels and tidies have no address, a power strip only with a socket', () => {
  expect(onNetwork('patch-panel', type('gen-panel-24'))).toBe(false);
  expect(onNetwork('pdu', type('gen-pdu-1u'))).toBe(false);
  expect(onNetwork('laptop', type('gen-laptop'))).toBe(true);
});
