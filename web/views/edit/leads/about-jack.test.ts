import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../../shared/demo/live.ts';
import { demoSite } from '../../../../shared/demo/site.ts';
import { findModel } from '../../../../shared/library/index.ts';
import { lookup, type Side } from '../../../../shared/lookup.ts';
import { emptyLive, portEnd } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { CableEnd, Site } from '../../../../shared/schema.ts';
import { aboutJack } from './about-jack.ts';
import { jacksOf } from './ends.ts';

const site = demoSite();
const live = demoLive('2026-12-23T06:00:00.000Z');
const about = (id: string, port: string, o: { side?: Side; other?: CableEnd; mine?: string; shared?: boolean; sayPoe?: boolean; on?: Site; quiet?: boolean } = {}) => {
  const here = o.on ?? site;
  const d = lookup(here).device.get(id)!;
  const side = o.side ?? 'front';
  return aboutJack(here, o.quiet ? emptyLive(site.id) : live, d, side, jacksOf(here, d, side, o.other ?? null, o.mine).find((j) => j.id === port)!, o);
};

describe('what is said about a jack', () => {
  it('names the lead in it and where that goes', () => expect(about('core', 'lan-17')).toEqual({ is: 'Taken', full: 'Yellow lead A-17, going to Patch panel A port 17', brief: 'A-17, to Patch panel A port 17' }));
  it('does without the colour when nobody has said', () => {
    const on = applyOps(site, [{ op: 'cable.update', id: 'lead-core-17', patch: { color: null, label: '' } }]).site;
    expect(about('core', 'lan-17', { on })).toEqual({ is: 'Taken', full: 'Lead, going to Patch panel A port 17', brief: 'Lead, to Patch panel A port 17' });
  });
  it('says no more than the name of something with one port', () => expect(about('panel-a', 'p-17', { side: 'back' }).brief).toBe('A-17, to Taproom access point'));
  it('says why a plug won’t fit', () => expect(about('pdu', 'out-8', { other: portEnd('core', 'lan-19') })).toMatchObject({ is: 'Can’t be used', full: expect.stringMatching(/power/) }));
  it('knows the other end of the same cable', () => expect(about('core', 'lan-19', { other: portEnd('core', 'lan-19') }).full).toMatch(/other end of this cable/));
  it('says what a panel jack leads to', () => {
    expect(about('panel-b', 'p-11', { side: 'back' }).full).toBe('Patched to Office switch port 11');
    expect(about('panel-a', 'p-1', { on: applyOps(site, [{ op: 'cable.remove', id: 'lead-core-1' }]).site })).toMatchObject({ is: 'Free', full: expect.stringMatching(/^Leads to Till 1/) });
    expect(about('panel-a', 'p-19').full).toBe('');
  });
  it('points out where a cable being moved came from', () => {
    for (const [id, port] of [['panel-a', 'p-17'], ['core', 'lan-17']]) expect(about(id, port, { mine: 'lead-core-17' })).toEqual({ is: 'Where it was', full: '', brief: 'Where it was' });
  });
  it('says PoE in the list only when asked', () => {
    expect(about('core', 'lan-19')).toEqual({ is: 'Free', full: 'PoE+, up to 30 W', brief: '' });
    expect(about('core', 'lan-19', { sayPoe: true }).brief).toBe('PoE+');
  });
  it('says which port it is once someone has labelled it', () => {
    const labelled = applyOps(site, [{ op: 'port.update', deviceId: 'core', portId: 'lan-19', patch: { label: 'Stage left' } }, { op: 'port.update', deviceId: 'core', portId: 'lan-17', patch: { label: 'Taproom' } }]).site;
    expect(about('core', 'lan-19', { on: labelled })).toEqual({ is: 'Free', full: 'Port 19. PoE+, up to 30 W', brief: 'Port 19' });
    expect(about('core', 'lan-17', { on: labelled })).toEqual({ is: 'Taken', full: 'Port 17. Yellow lead A-17, going to Patch panel A port 17', brief: 'Port 17, A-17, to Patch panel A port 17' });
  });
  it('gives a note', () => expect(about('core', 'lan-24')).toMatchObject({ is: 'Free', full: expect.stringMatching(/canning crew/) }));
  it('says when a port is off, and why if somebody wrote that down', () => {
    expect(about('core', 'lan-48')).toEqual({ is: 'Turned off on purpose', full: 'Turned off: old line to the shed.', brief: 'Turned off: old line to the shed.' });
    const plain = applyOps(site, [{ op: 'port.update', deviceId: 'core', portId: 'lan-48', patch: { note: '' } }]).site;
    expect(about('core', 'lan-48', { on: plain })).toEqual({ is: 'Turned off on purpose', full: 'A cable here does nothing until it is turned on', brief: 'On purpose' });
  });
  it('names the socket it shares a port with when that one is in use', () => {
    const t = findModel('D-Link', 'DGS-1210-28')!; // 25 to 28 are also 25F to 28F
    const swapped = { ...site, templates: { ...site.templates, [t.id]: t }, devices: site.devices.map((d) => (d.id === 'office-switch' ? { ...d, templateId: t.id } : d)), cables: site.cables.filter((c) => ![c.a, c.b].some((e) => e.type === 'port' && e.deviceId === 'office-switch')) };
    const socket = (name: string): string => jacksOf(swapped, lookup(swapped).device.get('office-switch')!, 'front', null).find((j) => j.name === name)!.id;
    expect(about('office-switch', socket('25F'), { on: swapped, shared: true, quiet: true })).toEqual({ is: 'Shares its port with 25', full: 'That one is in use, and only one of the two sockets works at a time', brief: 'Shares its port with 25' });
  });
});

describe('a jack that is in use but not in the record', () => {
  const printer = [...lookup(site).device.values()].find((d) => d.name === 'Office printer')!;
  it('says what the switch can see on it', () => {
    // The sample's printer has moved and nobody has written that down.
    expect(about('office-switch', 'lan-7')).toEqual({ is: 'In use, but not in the record', full: 'Office printer is on it, going by the switch', brief: 'Office printer is on it' });
    expect(about('office-switch', 'lan-7', { quiet: true }).full).not.toMatch(/printer/);
  });
  it('doesn’t say that a printer is plugged into itself', () => {
    const loose = { ...site, cables: site.cables.filter((c) => ![c.a, c.b].some((e) => e.type === 'port' && e.deviceId === printer.id)) };
    expect(about(printer.id, 'lan-1', { on: loose }).full).toBe('Plugged into Office switch port 7, going by the switch');
  });
});
