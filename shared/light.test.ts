import { describe, expect, it } from 'vitest';
import { demoLive } from './demo/live.ts';
import { demoSite } from './demo/site.ts';
import { deviceLight, portLight } from './light.ts';
import { CORE, CORE_HOST, cord, device, host, live, mac, port, scanned, siteOf, view } from './live/test-kit.ts';
import { lookup } from './lookup.ts';
import type { Cable, Device, SwitchPort } from './schema.ts';
import { networkMap } from './trace.ts';

const PC = device('pc', 'computer');
const AP = device('ap', 'access-point');
const PANEL = device('panel', 'patch-panel', { templateId: 'gen-panel-24' });
const OTHER = device('sw2', 'switch', { templateId: 'gen-switch-24-poe' });
const INTERNET = cord('Internet: fibre', 'sw/lan-24');
const watched = (d: Device): Device => ({ ...d, watch: true });

/** The light at a port such as 'pc/lan-1', when port 1 of the core switch says this about itself. */
function at(jack: string, now: Partial<SwitchPort>, devices: Device[], cables: Cable[]): { light: string; words: string } {
  const [deviceId, portId] = jack.split('/');
  return portLight(siteOf(devices, { cables }), live({ hosts: [CORE_HOST], switches: [view(CORE_HOST.key, [port(1, now)])] }), deviceId, portId);
}
const DOWN = { up: false, speed: null };

describe('the light on a port', () => {
  it('is green at full speed, orange when it could be faster, and says so', () => {
    const lead = [cord('sw/lan-1', 'pc/lan-1')];
    for (const jack of ['sw/lan-1', 'pc/lan-1']) {
      expect(at(jack, { up: true, speed: 1000 }, [CORE, PC], lead)).toEqual({ light: 'good', words: 'Linked at 1 Gb' });
      expect(at(jack, { up: true, speed: 100 }, [CORE, PC], lead)).toEqual({ light: 'slow', words: 'Linked at 100 Mb, slower than it should be' });
    }
    expect(at('sw/lan-1', { up: true, speed: 1000, poe: 'at', watts: 6.2 }, [CORE, PC], lead).words).toBe('Linked at 1 Gb, giving 6.2 W');
  });
  it('is dark when the port was turned off, on the switch or in the record', () => {
    expect(at('sw/lan-1', { ...DOWN, enabled: false }, [CORE], [])).toEqual({ light: 'off', words: 'Turned off on the switch' });
    expect(at('sw/lan-1', DOWN, [{ ...CORE, ports: { 'lan-1': { label: '', vlan: '', note: '', off: true } } }], [])).toEqual({ light: 'off', words: 'Turned off on purpose' });
  });
  it('is dark when nobody has said how it is doing', () => {
    expect(at('sw/lan-2', DOWN, [CORE], [])).toEqual({ light: 'off', words: 'Nothing recorded here' });
    expect(at('sw/lan-2', DOWN, [CORE, PC], [cord('sw/lan-2', 'pc/lan-1')])).toEqual({ light: 'off', words: 'Cable recorded, link not known' });
  });
});

describe('a cable with no link', () => {
  it('is only wrong when the thing it feeds is on watch, whichever end is looked at', () => {
    const lead = [cord('sw/lan-1', 'pc/lan-1')];
    for (const jack of ['sw/lan-1', 'pc/lan-1']) {
      expect(at(jack, DOWN, [CORE, watched(PC)], lead), jack).toEqual({ light: 'bad', words: 'No link, and there should be one' });
      expect(at(jack, DOWN, [watched(CORE), PC], lead), jack).toEqual({ light: 'off', words: 'Cable recorded, no link right now' });
    }
  });
  it('goes by the one further from the internet when both pass the network on', () => {
    const lead = [INTERNET, cord('sw/lan-1', 'ap/lan-1')];
    for (const jack of ['sw/lan-1', 'ap/lan-1']) {
      expect(at(jack, DOWN, [CORE, watched(AP)], lead).light, jack).toBe('bad');
      expect(at(jack, DOWN, [watched(CORE), AP], lead).light, jack).toBe('off');
    }
  });
  it('goes by either of them when nobody knows which that is', () => {
    const lead = [cord('sw/lan-1', 'sw2/lan-1')];
    expect(at('sw/lan-1', DOWN, [CORE, watched(OTHER)], lead).light).toBe('bad');
    expect(at('sw/lan-1', DOWN, [watched(CORE), OTHER], lead).light).toBe('bad');
    expect(at('sw/lan-1', DOWN, [CORE, OTHER], lead).light).toBe('off');
  });
  it('is not wrong when nothing is recorded past a patch panel, or the lead goes to a place', () => {
    expect(at('sw/lan-1', DOWN, [watched(CORE), watched(PANEL)], [cord('sw/lan-1', 'panel/p-1')]).light).toBe('off');
    expect(at('sw/lan-1', DOWN, [watched(CORE)], [cord('sw/lan-1', 'The shed')]).light).toBe('off');
    expect(at('sw/lan-1', DOWN, [watched(CORE)], [])).toEqual({ light: 'off', words: 'Nothing plugged in' });
  });
  it('is not wrong for a console lead, which never has one', () => {
    for (const jack of ['sw/lan-1', 'pc/lan-1']) expect(at(jack, DOWN, [CORE, watched(PC)], [cord('sw/lan-1', 'pc/lan-1', { kind: 'console' })])).toEqual({ light: 'off', words: 'Cable recorded, no link right now' });
  });
  it('is wrong when the internet comes in on it, and the gear it reaches is on watch', () => {
    const lead = [cord('Internet: fibre', 'sw/lan-1')];
    expect(at('sw/lan-1', DOWN, [watched(CORE)], lead).light).toBe('bad');
    expect(at('sw/lan-1', DOWN, [CORE], lead).light).toBe('off');
  });
});

it('lights a device green when it answers, and red only when it was meant to', () => {
  const pc = device('pc', 'computer', { mac: mac(1) });
  const site = (d: Device) => siteOf([d]);
  const seen = (online: boolean) => live({ hosts: [host({ mac: mac(1), online })] });
  expect(deviceLight(site(pc), seen(true), 'pc')).toEqual({ light: 'good', words: 'On the network' });
  expect(deviceLight(site(pc), seen(false), 'pc')).toEqual({ light: 'off', words: 'Gone quiet' });
  expect(deviceLight(site(watched(pc)), seen(false), 'pc')).toEqual({ light: 'bad', words: 'Gone quiet' });
  expect(deviceLight(site(watched(pc)), live({ lastScan: scanned() }), 'pc')).toEqual({ light: 'off', words: 'Not seen on the network' });
  // Before the first scan nobody has looked, and 'not seen' would sound as if something were wrong with it.
  expect([deviceLight(site(pc), live({}), 'pc'), deviceLight(site(watched(pc)), null, 'pc')].map((x) => x.words)).toEqual(['Not scanned yet', 'Not scanned yet']);
});

it('shows the same light at both ends of every cable in the sample, except where a lead was moved', () => {
  const site = demoSite();
  const l = lookup(site);
  const seen = demoLive('2026-12-23T04:00:00.000Z');
  const differ = networkMap(site).links.filter(({ a, b }) => portLight(site, seen, a.deviceId, a.portId).light !== portLight(site, seen, b.deviceId, b.portId).light);
  expect(differ.flatMap(({ a, b }) => [l.device.get(a.deviceId)?.name, l.device.get(b.deviceId)?.name]).sort()).toEqual(['Office printer', 'Office switch']);
});
