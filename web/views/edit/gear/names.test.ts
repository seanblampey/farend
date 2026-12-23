import { describe, expect, it } from 'vitest';
import { demoSite } from '../../../../shared/demo/site.ts';
import { GENERIC } from '../../../../shared/library/generic.ts';
import { makeDevice, makeRack, makeRoom, makeSite } from '../../../../shared/make.ts';
import type { Place, Site, Template } from '../../../../shared/schema.ts';
import { nextName, suggestName } from './names.ts';
import { withRoom } from './place.ts';

const type = (id: string): Template => GENERIC.find((t) => t.id === id) as Template;
const inRack = (rackId: string): Place => ({ type: 'rack', rackId, u: 5, offset: 0, side: 'front' });
const inRoom = (room: string | null): Place => ({ type: 'room', roomId: room, spot: '' });

describe('suggested names', () => {
  const site = demoSite();
  it('carries on a row that is already numbered or lettered', () => {
    expect(suggestName(site, type('gen-till'), inRoom('room-taproom'))).toBe('Till 4');
    expect(suggestName(site, type('gen-panel-24'), inRack('rack-main'))).toBe('Patch panel D');
    expect(suggestName(site, type('gen-panel-48'), inRack('rack-pack'))).toBe('Patch panel D');
  });
  it('follows something just like it in the same place', () => {
    expect(suggestName(site, type('gen-switch-24-poe'), inRack('rack-main'))).toBe('Office switch 2');
    expect(suggestName(site, type('gen-switch-24-poe'), inRack('rack-pack'))).toBe('Packaging switch 2');
    expect(suggestName(site, type('gen-camera'), inRoom('room-taproom'))).toBe('Taproom camera 2');
  });
  it('uses the room or the rack when nothing like it is there yet', () => {
    expect(suggestName(site, type('gen-camera'), inRoom('room-office'))).toBe('Office camera');
    expect(suggestName(site, type('gen-ap'), inRoom('room-cold'))).toBe('Cold store access point');
    expect(suggestName(site, type('gen-tv'), inRoom('room-office'))).toBe('Office screen');
    expect(suggestName(site, type('gen-storage-2u'), inRack('rack-pack'))).toBe('Packaging storage');
  });
  it('uses a room that is only being added with it', () => {
    const room = makeRoom('Keg store');
    expect(suggestName(withRoom(site, room), type('gen-camera'), inRoom(room.id))).toBe('Keg store camera');
    expect(withRoom(site, site.rooms[0])).toBe(site);
    expect(withRoom(site)).toBe(site);
  });
  it('leaves the rack out of it when the rack’s name says nothing', () => {
    expect(suggestName(site, type('gen-router'), inRack('rack-main'))).toBe('Router');
    expect(suggestName(site, type('gen-modem-cable'), inRack('rack-main'))).toBe('Cable modem');
    expect(suggestName(site, type('gen-camera'), inRoom(null))).toBe('Camera');
  });
  it('goes by what a thing is when it is only drawn as something similar', () => {
    expect(suggestName(site, type('gen-other'), inRoom('room-taproom'), 'mobile')).toBe('Taproom phone');
    expect(suggestName(site, type('gen-other'), inRoom(null), 'mobile')).toBe('Phone');
    // The office has a printer drawn like this already, but a camera is no second printer.
    expect(suggestName(site, type('gen-printer'), inRoom('room-office'))).toBe('Office printer 2');
    expect(suggestName(site, type('gen-printer'), inRoom('room-office'), 'camera')).toBe('Office camera');
  });
  it('calls tidies and shelves what they are', () => {
    expect(suggestName(site, type('gen-tidy-1u'), inRack('rack-main'))).toBe('Cable tidy');
    expect(suggestName(site, type('gen-shelf-1u'), inRack('rack-main'))).toBe('Shelf');
  });
  it('never hands out a name that is taken', () => {
    const place = inRoom('r');
    let s: Site = makeSite({ name: 'Two rooms', rooms: [makeRoom('Hall', 'r')], racks: [makeRack({ id: 'k', name: 'Rack' })] });
    const names: string[] = [];
    for (let i = 0; i < 5; i++) {
      const name = suggestName(s, type('gen-camera'), place);
      names.push(name);
      s = { ...s, devices: [...s.devices, makeDevice({ name, templateId: 'gen-camera', kind: 'camera', place })] };
    }
    expect(names).toEqual(['Hall camera', 'Hall camera 2', 'Hall camera 3', 'Hall camera 4', 'Hall camera 5']);
  });
});

describe('nextName', () => {
  it('counts on in numbers or letters, past any that are taken', () => {
    expect(nextName('Till 3', ['Till 4'])).toBe('Till 5');
    expect(nextName('Patch panel C', [])).toBe('Patch panel D');
    expect(nextName('Patch panel Z', [])).toBe('Patch panel 27');
    expect(nextName('Front desk phone', ['front desk phone 2'])).toBe('Front desk phone 3');
  });
});
