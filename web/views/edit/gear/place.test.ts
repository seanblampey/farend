import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { lookup } from '../../../../shared/lookup.ts';
import { makeDevice, makeRoom, makeSite } from '../../../../shared/make.ts';
import { applyOps } from '../../../../shared/ops.ts';
import type { Device, Site, Template } from '../../../../shared/schema.ts';
import { templateOps } from './groundwork.ts';
import { placeNow, placeOps, resettle, startPlace, toPlace, type Choice } from './place.ts';

const site = demoSite();
const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;
const addWith = (s: Site, c: Choice, t: Template): Site => {
  const place = toPlace(c);
  if (!place) throw new Error('nowhere');
  return applyOps(s, [...templateOps(s, t), ...placeOps(s, c, t), { op: 'device.add', device: makeDevice({ name: 'New', kind: t.kind, templateId: t.id, place }) }]).site;
};

describe('where a new device starts', () => {
  it('starts in a rack for network gear, and in a room for things people use', () => {
    expect(startPlace(site, type('gen-switch-24'))).toMatchObject({ where: 'rack', rackId: 'rack-main', at: { u: 18 } });
    expect(startPlace(site, type('gen-camera')).where).toBe('room');
    expect(startPlace(site, type('gen-printer')).where).toBe('room');
  });
  it('puts a phone in a room even when it is only drawn as a small box', () => {
    expect(startPlace(site, type('gen-other')).where).toBe('rack');
    expect(startPlace(site, type('gen-other'), { kind: 'mobile' }).where).toBe('room');
  });
  it('prefers the rack on screen, then whichever has room', () => {
    expect(startPlace(site, type('gen-switch-24'), { racks: [null, 'rack-pack'] })).toMatchObject({ rackId: 'rack-pack', at: { u: 6 } });
    const tall = { ...type('gen-server-2u'), id: 'x', units: 5, height: 220 };
    expect(startPlace(site, tall, { racks: ['rack-pack'] }).rackId).toBe('rack-main');
  });
  it('starts at the empty unit someone picked', () => {
    const place = { type: 'rack' as const, rackId: 'rack-main', u: 8, offset: 0, side: 'front' as const };
    expect(startPlace(site, type('gen-switch-24'), { place }).at?.u).toBe(8);
    expect(startPlace(site, type('gen-camera'), { place }).where).toBe('rack');
  });
  it('goes back to a room for something that lives in one and doesn’t fit the unit that was picked', () => {
    const place = { type: 'rack' as const, rackId: 'rack-main', u: 18, offset: 0, side: 'front' as const };
    expect(startPlace(site, type('gen-ap'), { place }).where).toBe('room');
    expect(startPlace(site, type('gen-ups-2u'), { place })).toMatchObject({ where: 'rack', at: { u: 9 } });
  });
  it('uses a room when the site has no racks', () => {
    expect(startPlace(makeSite({ name: 'New' }), type('gen-switch-24'))).toMatchObject({ where: 'room', rackId: null, at: null, room: null });
  });
});

describe('changing your mind', () => {
  it('stays put when it still fits, and otherwise moves as little as it can', () => {
    const c = { ...startPlace(site, type('gen-switch-24')), at: { u: 7, offset: 0 } };
    expect(resettle(site, c, type('gen-ups-2u')).at?.u).toBe(7);
    expect(resettle(site, { ...c, at: { u: 10, offset: 0 } }, type('gen-ups-2u')).at?.u).toBe(9);
    expect(resettle(site, { ...c, rackId: 'rack-pack' }, type('gen-switch-24')).at?.u).toBe(6);
  });
  it('knows where a recorded device is now', () => {
    const l = lookup(site);
    const core = l.device.get('core') as Device;
    expect(toPlace(placeNow(site, core, type(core.templateId)))).toEqual(core.place);
    const till = l.device.get('till-1') as Device;
    expect(toPlace(placeNow(site, till, type(till.templateId)))).toEqual(till.place);
    const lte = l.device.get('lte') as Device;
    expect(toPlace(placeNow(site, lte, type(lte.templateId)))).toEqual(lte.place);
  });
});

describe('what goes in first', () => {
  it('brings a shelf for small gear with nothing under it', () => {
    const t = type('gen-switch-5');
    const c = startPlace(site, t);
    const after = addWith(site, c, t);
    expect(after.devices.length - site.devices.length).toBe(2);
    expect(after.devices.find((d) => d.kind === 'shelf' && d.place.type === 'rack' && d.place.u === 18)).toBeTruthy();
    expect(placeOps(site, { ...c, shelf: false }, t)).toEqual([]);
    // The next one can share that shelf, so no second shelf is needed.
    const next = startPlace(after, t, { racks: ['rack-main'] });
    expect(next.at).toMatchObject({ u: 18 });
    expect(placeOps(after, next, t)).toEqual([]);
  });
  it('adds a new room along with the device', () => {
    const room = makeRoom('Roof');
    const c: Choice = { ...startPlace(site, type('gen-camera')), room, spot: ' By the hatch ' };
    const after = addWith(site, c, type('gen-camera'));
    expect(after.rooms.at(-1)).toEqual(room);
    expect(after.devices.at(-1)?.place).toEqual({ type: 'room', roomId: room.id, spot: 'By the hatch' });
    expect(placeOps(site, { ...c, room: site.rooms[0] }, type('gen-camera'))).toEqual([]);
  });
});
