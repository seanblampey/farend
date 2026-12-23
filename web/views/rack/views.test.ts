import { expect, it } from 'vitest';
import { demoSite } from '../../../shared/demo/site.ts';
import { gearView, viewOf } from './views.ts';

const site = demoSite();

it('goes to the thing itself when it is in a rack', () => {
  expect(viewOf(site, { type: 'rack', id: 'rack-pack' })).toEqual({ view: { type: 'rack', rackId: 'rack-pack' }, rackId: 'rack-pack' });
  expect(viewOf(site, { type: 'device', id: 'core' })).toEqual({ view: { type: 'device', deviceId: 'core' }, rackId: 'rack-main' });
  expect(viewOf(site, { type: 'port', deviceId: 'panel-a', portId: '17' })).toEqual({ view: { type: 'port', deviceId: 'panel-a', portId: '17' }, rackId: 'rack-main' });
});

it('goes to the port that feeds something when it is out in the building', () => {
  const feeds = { view: { type: 'port', deviceId: 'core', portId: 'lan-17' }, rackId: 'rack-main' };
  expect(viewOf(site, { type: 'device', id: 'ap-taproom' })).toEqual(feeds);
  expect(viewOf(site, { type: 'cable', id: 'lead-core-17' })).toEqual(feeds);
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
