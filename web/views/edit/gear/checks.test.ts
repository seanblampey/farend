import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { makeRack, makeRoom } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Device, Template } from '../../../../shared/schema.ts';
import { alsoHas, changes, inRoom, readIp, readLink, readMac, readName, roomFor, roomNamed, tryOut } from './checks.ts';
import { shelfOps, templateOps } from './groundwork.ts';

const site = demoSite();
const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;

describe('what people type', () => {
  it('reads addresses, with or without the bits around them', () => {
    expect(readIp(' 10.20.0.15 ')).toEqual({ value: '10.20.0.15', error: null });
    expect(readIp('https://10.20.0.15/login').value).toBe('10.20.0.15');
    expect(readIp('10.20.0.15/24').value).toBe('10.20.0.15');
    expect(readIp('10.20.0.15:8443').value).toBe('10.20.0.15');
    expect(readIp('2001:DB8::1')).toEqual({ value: '2001:db8::1', error: null });
    expect(readIp('').error).toBeNull();
    expect(readIp('10.20.0.300').error).toMatch(/four numbers/);
    expect(readIp('printer').error).toMatch(/isn’t an address/);
  });
  it('tidies a MAC however it was copied', () => {
    for (const x of ['00:00:5E:00:53:1F', '00-00-5e-00-53-1f', '0000.5e00.531f', '00005E00531F']) expect(readMac(x), x).toEqual({ value: '00:00:5e:00:53:1f', error: null });
    expect(readMac('00:00:5e').error).toMatch(/twelve/);
    expect(readMac('  ')).toEqual({ value: '', error: null });
  });
  it('puts https in front of a bare address, and refuses anything that could run', () => {
    expect(readLink('10.20.0.2')).toEqual({ value: 'https://10.20.0.2', error: null });
    expect(readLink('http://10.20.0.2:8080/').value).toBe('http://10.20.0.2:8080/');
    for (const bad of ['javascript:alert(1)', 'javascript://x', 'ftp://10.20.0.2', 'front desk', 'data:text/html,x']) expect(readLink(bad).error, bad).toBeTruthy();
  });
  it('asks for a name', () => {
    expect(readName('  ', 'the rack').error).toBe('Give the rack a name.');
    expect(readName(' Till 4 ')).toEqual({ value: 'Till 4', error: null });
    expect(readName('x'.repeat(121)).error).toMatch(/too long/);
  });
  it('notices an address that is already taken, but not by itself', () => {
    expect(alsoHas(site, 'ip', '10.20.0.131')?.name).toBe('Till 1');
    expect(alsoHas(site, 'ip', '10.20.0.131', 'till-1')).toBeNull();
    expect(alsoHas(site, 'ip', '')).toBeNull();
    const six = applyOps(site, [{ op: 'device.update', id: 'till-1', patch: { ip: '2001:db8:0:0::1' } }]).site;
    expect(alsoHas(six, 'ip', '2001:db8::1')?.name).toBe('Till 1'); // the same address, written another way
  });
});

describe('what changed', () => {
  const before = site.devices.find((d) => d.id === 'core') as Device;
  it('holds only the fields that are different', () => {
    expect(changes(before, { ...before, place: { ...before.place } })).toEqual({});
    expect(changes(before, { ...before, name: 'Main switch', notes: 'New' })).toEqual({ name: 'Main switch', notes: 'New' });
  });
  it('can be tried without being made', () => {
    expect(tryOut(site, [{ op: 'device.update', id: 'core', patch: { templateId: 'gen-switch-24-poe' } }])?.problem).toBe('ports-in-use');
    expect(tryOut(site, [{ op: 'device.update', id: 'core', patch: { name: 'Main switch' } }])).toBeNull();
    expect(site.devices.find((d) => d.id === 'core')?.name).toBe('Core switch');
  });
});

it('counts what is in a room, and finds a room by name', () => {
  expect(inRoom(site, 'room-taproom')).toEqual({ racks: 0, devices: 7 });
  expect(inRoom(site, 'room-comms').racks).toBe(1);
  expect(roomNamed(site, ' cold STORE ')?.id).toBe('room-cold');
  expect(roomNamed(site, 'Cold store', 'room-cold')).toBeNull();
});

it('takes the name of a new room from the first letter, so nothing typed is ever lost', () => {
  const fresh = makeRoom('');
  const office = site.rooms.find((r) => r.id === 'room-office')!;
  const say = (text: string) => roomFor(site, text, { fresh, before: office });
  expect(say('  ')).toBe(office);
  expect(say('K')).toEqual({ id: fresh.id, name: 'K' });
  expect(say(' Keg store ')).toEqual({ id: fresh.id, name: 'Keg store' });
  expect(say('cold store')?.id).toBe('room-cold');
  expect(roomFor(site, '', { fresh, before: null })).toBeNull();
});

describe('what goes in first', () => {
  it('adds a type once, and leaves the site’s own copy alone', () => {
    expect(templateOps(site, type('gen-router'))).toHaveLength(1);
    expect(templateOps(site, type('gen-till'))).toEqual([]);
  });
  it('makes a shelf that fits the rack', () => {
    const s = { ...site, racks: [...site.racks, makeRack({ id: 'small', name: 'Small', inches: 10, units: 6 })] };
    const place = { type: 'rack' as const, rackId: 'small', u: 3, offset: 40, side: 'front' as const };
    const made = applyOps(s, shelfOps(s, place)).site;
    const shelf = made.devices.at(-1) as Device;
    expect(shelf).toMatchObject({ kind: 'shelf', place: { u: 3, offset: 0 } });
    expect(made.templates[shelf.templateId].width).toBe(254);
  });
});
