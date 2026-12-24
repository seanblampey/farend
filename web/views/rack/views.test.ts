import { expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { gearView, jackFor, viewOf } from './views.ts';

const site = demoSite();

it('goes to the thing itself when it is in a rack', () => {
  expect(viewOf(site, { type: 'rack', id: 'rack-pack' })).toEqual({ view: { type: 'rack', rackId: 'rack-pack' }, rackId: 'rack-pack' });
  expect(viewOf(site, { type: 'device', id: 'core' })).toEqual({ view: { type: 'device', deviceId: 'core' }, rackId: 'rack-main' });
  expect(viewOf(site, { type: 'port', deviceId: 'panel-a', portId: 'p-17' })).toEqual({ view: { type: 'lead', deviceId: 'panel-a', portId: 'p-17' }, rackId: 'rack-main' });
});

it('goes right up to the port when asked to zoom', () => {
  const port = { view: { type: 'port', deviceId: 'core', portId: 'lan-17' }, rackId: 'rack-main' };
  expect(viewOf(site, { type: 'port', deviceId: 'core', portId: 'lan-17' }, true)).toEqual(port);
  expect(viewOf(site, { type: 'device', id: 'ap-taproom' }, true)).toEqual(port);
  expect(jackFor(site, { type: 'cable', id: 'lead-core-17' })).toEqual({ deviceId: 'core', portId: 'lan-17', rackId: 'rack-main' });
  expect(jackFor(site, { type: 'device', id: 'core' })).toBeNull();
});

it('goes to the port that feeds something when it is out in the building', () => {
  const feeds = { view: { type: 'lead', deviceId: 'core', portId: 'lan-17' }, rackId: 'rack-main' };
  expect(viewOf(site, { type: 'device', id: 'ap-taproom' })).toEqual(feeds);
  expect(viewOf(site, { type: 'cable', id: 'lead-core-17' })).toEqual(feeds);
});

it('shows the very cable that was picked, however long its run is', () => {
  // Each cable plugged into the front of something in a rack is shown at a jack of its own.
  const inRack = (id: string) => site.devices.find((d) => d.id === id)?.place.type === 'rack';
  let checked = 0;
  for (const c of site.cables) {
    const own = [c.a, c.b].flatMap((e) => (e.type === 'port' && e.side === 'front' && inRack(e.deviceId) ? [`${e.deviceId}/${e.portId}`] : []));
    if (!own.length) continue;
    const to = viewOf(site, { type: 'cable', id: c.id })!.view as { deviceId: string; portId: string };
    expect(own, c.id).toContain(`${to.deviceId}/${to.portId}`);
    checked++;
  }
  expect(checked).toBeGreaterThan(30);
});

it('stays where it is when there is nothing in a rack to look at', () => {
  expect(viewOf(site, { type: 'site' })).toBeNull();
  expect(viewOf(site, { type: 'device', id: 'no-such-thing' })).toBeNull();
  expect(viewOf(site, { type: 'rack', id: 'no-such-rack' })).toBeNull();
});

it('shows the whole of the picked gear while plugging things together', () => {
  expect(gearView(site, { type: 'port', deviceId: 'core', portId: 'lan-17' })).toEqual({ type: 'device', deviceId: 'core' });
  expect(gearView(site, { type: 'device', id: 'ap-taproom' })).toEqual({ type: 'device', deviceId: 'core' });
  expect(gearView(site, { type: 'rack', id: 'rack-pack' })).toEqual({ type: 'rack', rackId: 'rack-pack' });
  expect(gearView(site, null)).toBeNull();
});
