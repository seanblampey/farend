import { expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { gearView, jackFor, jackView, viewOf } from './views.ts';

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

it('comes near enough to the picked gear to plug things into it', () => {
  const near = { view: { type: 'jacks', deviceId: 'core', near: { portId: 'lan-17', side: 'front' } }, rackId: 'rack-main' };
  expect(gearView(site, { type: 'port', deviceId: 'core', portId: 'lan-17' })).toEqual(near);
  expect(gearView(site, { type: 'device', id: 'ap-taproom' })).toEqual(near);
  expect(gearView(site, { type: 'device', id: 'core' })).toEqual({ view: { type: 'jacks', deviceId: 'core' }, rackId: 'rack-main' });
  expect(gearView(site, { type: 'rack', id: 'rack-pack' })).toEqual({ view: { type: 'rack', rackId: 'rack-pack' }, rackId: 'rack-pack' });
  expect(gearView(site, null)).toBeNull();
});

it('goes to the very jack that was chosen in a list, round the back too, and nowhere when it isn’t in a rack', () => {
  expect(jackView(site, { deviceId: 'panel-a', portId: 'p-20', side: 'back' })).toEqual({ view: { type: 'jacks', deviceId: 'panel-a', near: { portId: 'p-20', side: 'back' } }, rackId: 'rack-main' });
  expect(jackView(site, { deviceId: 'ap-taproom', portId: 'lan-1', side: 'front' })).toBeNull();
});
