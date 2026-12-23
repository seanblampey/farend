import { describe, expect, it } from 'vitest';
import { demoLive } from '../../../../shared/demo/live.ts';
import { demoSite } from '../../../../shared/demo/site.ts';
import { LIBRARY } from '../../../../shared/library/index.ts';
import { suggestions } from '../../../../shared/live.ts';
import { host, keyOf, live, mac, port, view } from '../../../../shared/live/test-kit.ts';
import { makeCable, makeDevice, portEnd } from '../../../../shared/make.ts';
import type { Template } from '../../../../shared/schema.ts';
import { provenCable, readFound } from './found.ts';

const sample = demoLive('2026-12-23T04:00:00.000Z');
const type = (id: string): Template => LIBRARY.find((t) => t.id === id) as Template;
const SENSOR = '00-00-5e-00-53-26';
const VISITOR = '00-00-5e-00-53-25';
const key = keyOf(mac(90));

describe('something found on the network', () => {
  it('fills in what the network knows, and finds the real model', () => {
    const found = readFound(live({
      hosts: [host({ mac: mac(90), ips: ['10.20.0.9'], name: 'shed-switch.sbc.local', kind: 'switch', maker: 'Ubiquiti', link: 'https://10.20.0.9' })],
      switches: [view(key, [port(1), port(2)], { maker: 'Ubiquiti', model: 'USW-24-PoE', serial: 'SAMPLE-1', firmware: '7.1.66' })],
    }), key);
    expect(found).toMatchObject({ name: 'shed-switch', about: 'It calls itself Ubiquiti USW-24-PoE, and this is that model.' });
    expect(found?.template.model).toBe('USW-24-PoE');
    expect(found?.fields).toEqual({ kind: 'switch', ip: '10.20.0.9', mac: mac(90), hostname: 'shed-switch', serial: 'SAMPLE-1', firmware: '7.1.66', link: 'https://10.20.0.9' });
  });
  it('draws something of the right size when it does not know the model', () => {
    const ports = Array.from({ length: 24 }, (_, i) => port(i + 1));
    const found = readFound(live({ hosts: [host({ mac: mac(90), ips: ['10.20.0.9'], kind: 'switch', maker: 'Acme' })], switches: [view(key, ports, { model: 'SwitchThing 24' })] }), key);
    expect(found).toMatchObject({ name: '', about: 'It calls itself Acme SwitchThing 24. That one isn’t in the list, so it is drawn as something similar.' });
    expect(found?.template.id).toMatch(/^gen-switch-24/);
  });
  it('says so when all it knows is the maker, or nothing at all', () => {
    expect(readFound(sample, SENSOR)).toMatchObject({
      name: 'Barrel room sensor', fields: { kind: 'sensor', ip: '10.20.0.56', link: 'http://10.20.0.56' },
      about: 'It is made by Sample Sensors, but it didn’t say which model. If you know, choose it.',
    });
    expect(readFound(sample, VISITOR)).toMatchObject({ name: '', fields: { kind: 'mobile', ip: '10.20.0.186', hostname: '' }, about: 'It didn’t say which model it is. If you know, choose it.' });
  });
  it('is null for something that is no longer in the list', () => expect(readFound(live({}), 'nothing')).toBeNull());
});

describe('the cable a switch has proved', () => {
  it('plugs into the device being added here, unless the chosen equipment has no such socket', () => {
    const cable = makeCable({ a: portEnd('theirs', 'lan-1'), b: portEnd('core', 'lan-30') });
    const list = [{
      id: 'x', kind: 'new-device' as const, title: '', detail: '', because: [], confidence: 'certain' as const, tone: 'look' as const, action: '', about: { type: 'host' as const, key },
      ops: [{ op: 'device.add' as const, device: makeDevice({ id: 'theirs', name: 'x', kind: 'camera', templateId: 'gen-camera', place: { type: 'room', roomId: null, spot: '' } }) }, { op: 'cable.add' as const, cable }],
    }];
    expect(provenCable(list, key, 'mine', type('gen-camera'))?.a).toMatchObject({ deviceId: 'mine', portId: 'lan-1' });
    expect(provenCable(list, key, 'mine', type('gen-panel-24'))).toBeNull();
    expect(provenCable([], key, 'mine', type('gen-camera'))).toBeNull();
  });
  it('is there for the sensor in the sample brewery, and not for the visitor on Wi-Fi', () => {
    const list = suggestions(demoSite(), sample);
    const t = readFound(sample, SENSOR)?.template as Template;
    expect(JSON.stringify(provenCable(list, SENSOR, 'mine', t))).toContain('"deviceId":"pack-switch","portId":"lan-9"');
    expect(provenCable(list, VISITOR, 'mine', t)).toBeNull();
  });
});
