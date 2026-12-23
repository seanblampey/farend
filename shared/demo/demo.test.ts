import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY } from '../library/index.ts';
import { deviceLive, matchHosts, matchPorts, mergeScan, portLive, suggestions, switchFor } from '../live.ts';
import { sayYes } from '../live/test-kit.ts';
import { templateOf } from '../lookup.ts';
import { STAGES, ScanReport, SiteLive, type Device, type Host, type Stage } from '../schema.ts';
import { demoLive } from './live.ts';
import { playScan, type PlayOptions } from './scan.ts';
import { demoSite } from './site.ts';

const NOW = '2026-12-23T08:30:00.000Z';
const minutesAgo = (iso: string, now = NOW): number => (Date.parse(now) - Date.parse(iso)) / 60_000;
const site = demoSite();
const live = demoLive(NOW);
const byId = new Map(site.devices.map((d) => [d.id, d]));
const hostOf = (id: string): Host => matchHosts(site, live).host.get(id) as Host;
const switches = site.devices.filter((d) => d.kind === 'switch');

describe('the sample brewery’s network', () => {
  it('has the right shape, and something on it for every recorded device with an address', () => {
    expect(SiteLive.parse(live)).toEqual(live);
    expect(live.siteId).toBe(site.id);
    for (const d of site.devices.filter((x) => x.ip)) expect(hostOf(d.id)?.ips, d.name).toEqual([d.ip]);
    for (const h of live.hosts) expect([h.because.length > 0, h.confidence > 0.5, h.kind !== 'other'], h.key).toEqual([true, true, true]);
  });
  it('tells its stories and nothing else: the fault first, then things to look at, then tidying up', () => {
    expect(suggestions(site, live).map((s) => `${s.tone}: ${s.title}`)).toEqual([
      'fault: Till 3 has stopped answering',
      'look: Accounts computer is linked at only 100 Mb',
      'look: Barrel room sensor is on the network but not in the record',
      'look: Office printer has moved to Office switch port 7',
      'tidy: The network knows the model and serial number of Music player',
    ]);
  });
  it('can be put right by saying yes, apart from what needs somebody to go and look', () => {
    const after = sayYes(site, suggestions(site, live));
    expect(suggestions(after, live).map((s) => s.kind).sort()).toEqual(['quiet', 'slow-link']);
    const find = (name: string): Device => after.devices.find((d) => d.name === name) as Device;
    expect(find('Barrel room sensor')).toMatchObject({ status: 'to-confirm', kind: 'sensor', ip: '10.20.0.56', mac: '00:00:5e:00:53:26' });
    expect(find('Music player').serial).toBe('SAMPLE-MUSIC-07');
    expect(after.templates[find('Music player').templateId].model).toBe('Tunebox 2');
  });
  it('has Till 3 quiet for about two hours, and everything else answering', () => {
    expect(minutesAgo(hostOf('till-3').lastSeen)).toBeCloseTo(121, 0);
    expect(site.devices.filter((d) => d.ip && deviceLive(site, live, d.id).state !== 'up').map((d) => d.id)).toEqual(['till-3']);
  });
  it('has a visitor’s phone on the taproom Wi-Fi, which is nobody’s business', () => {
    const phone = live.hosts.find((h) => h.privateMac) as Host;
    expect(phone).toMatchObject({ kind: 'mobile', wifiVia: hostOf('ap-taproom').key });
    expect(JSON.stringify(suggestions(site, live))).not.toContain(phone.key);
  });
  it('is dated from now, so it always looks fresh', () => {
    const later = '2027-03-01T10:00:00.000Z';
    const times = (now: string): number[] => { const l = demoLive(now); return [l.lastScan!.finishedAt, l.hosts.find((h) => !h.online)!.lastSeen].map((t) => minutesAgo(t, now)); };
    expect(times(later)).toEqual(times(NOW));
    expect(times(NOW)[0]).toBe(4);
    for (const now of [NOW, later, '2026-12-01T00:00:00.000Z']) for (const h of demoLive(now).hosts) expect(h.firstSeen <= h.lastSeen && h.lastSeen <= now, h.key).toBe(true);
  });
  it('uses no real makers, and only addresses kept for examples', () => {
    const text = JSON.stringify([live, live.lastScan]);
    for (const maker of new Set(LIBRARY.map((t) => t.maker).filter(Boolean))) expect(text.toLowerCase(), maker).not.toMatch(new RegExp(`\\b${maker.toLowerCase().replace(/[^a-z0-9]+/g, '.')}\\b`));
    for (const [m] of text.matchAll(/(?:[0-9a-f]{2}:){5}[0-9a-f]{2}/g)) expect(m).toMatch(/^00:00:5e:00:53:/);
    const known = new Set([...site.devices.map((d) => d.ip), '10.20.0.56', '10.20.0.186', '10.20.0.0']);
    for (const [ip] of text.matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g)) expect(known).toContain(ip);
  });
});

describe('what the sample’s switches say', () => {
  it('comes from all three of them, with every port lined up', () => {
    expect(switches.map((d) => d.id).sort()).toEqual(['core', 'office-switch', 'pack-switch']);
    for (const d of switches) {
      const view = switchFor(site, live, d.id)!;
      expect(matchPorts(templateOf(site, d), view).size, d.name).toBe(view.ports.length);
    }
  });
  it('shows ports the way the record and the stories have them', () => {
    const state = (deviceId: string, portId: string): string => { const p = portLive(site, live, deviceId, portId); return [p.state, p.slow && 'slow', p.powering && 'powering'].filter(Boolean).join(' '); };
    expect([state('cam-cold', 'lan-1'), state('till-3', 'lan-1'), state('core', 'lan-48'), state('core', 'lan-42'), state('pc-accounts', 'lan-1')]).toEqual(['up', 'down', 'off', 'up', 'up slow']);
    expect([state('office-switch', 'lan-5'), state('office-switch', 'lan-6'), state('office-switch', 'lan-7'), state('pack-switch', 'lan-9')]).toEqual(['up slow', 'down', 'up', 'up powering']);
    const slow = switches.flatMap((d) => [...matchPorts(templateOf(site, d), switchFor(site, live, d.id)!).keys()].filter((p) => portLive(site, live, d.id, p).slow).map((p) => `${d.id} ${p}`));
    expect(slow).toEqual(['office-switch lan-5']);
  });
  it('hangs together: every address on one port of each switch, every link up, and both ends of an uplink agreeing', () => {
    const answering = live.hosts.filter((h) => h.online && h.mac);
    for (const v of live.switches) {
      const heard = v.ports.flatMap((p) => p.macs);
      expect(new Set(heard).size, v.name).toBe(heard.length);
      expect([...heard].sort()).toEqual(answering.map((h) => h.mac).filter((m) => m !== live.hosts.find((h) => h.key === v.hostKey)!.mac).sort());
      for (const p of v.ports) {
        expect([p.up || (!p.macs.length && !p.neighbour && !p.watts && p.speed === null), (p.speed ?? 0) <= (p.maxSpeed ?? 0), p.poe !== 'none' || p.watts === null], `${v.name} ${p.name}`).toEqual([true, true, true]);
        if (p.neighbour) expect(p.macs).toContain(p.neighbour.mac);
      }
    }
    for (const k of live.links) {
      const p = live.switches.find((v) => v.hostKey === k.switchKey)!.ports.find((x) => x.index === k.portIndex)!;
      const h = live.hosts.find((x) => x.key === k.hostKey)!;
      expect([p.up, p.macs.includes(h.mac), k.confidence === 'certain' ? p.neighbour?.mac === h.mac : p.macs.length === 1], k.because).toEqual([true, true, true]);
    }
    const isSwitch = (key: string): boolean => live.switches.some((v) => v.hostKey === key);
    const uplinks = live.links.filter((k) => isSwitch(k.hostKey)).map((k) => `${k.switchKey} ${k.hostKey}`);
    expect(uplinks).toHaveLength(4);
    for (const pair of uplinks) expect(uplinks).toContain(pair.split(' ').reverse().join(' '));
  });
  it('gives watts close to the ones written down', () => {
    for (const c of site.cables) for (const e of [c.a, c.b]) {
      const port = c.watts && e.type === 'port' && byId.get(e.deviceId)?.kind === 'switch' ? portLive(site, live, e.deviceId, e.portId).port : null;
      if (port?.up) expect(Math.abs((port.watts ?? 0) - c.watts!), c.id).toBeLessThan(0.5);
    }
  });
});

describe('a pretend scan', () => {
  beforeEach(() => { vi.useFakeTimers({ now: new Date(NOW) }); });
  afterEach(() => { vi.useRealTimers(); });

  type Heard = { stages: Stage[][]; found: { key: string; label: string; total: number; at: number }[] };
  function play(p: Partial<PlayOptions> = {}): Heard & { done: Promise<ScanReport> } {
    const heard: Heard = { stages: [], found: [] };
    const began = Date.now();
    const done = playScan({ onStages: (s) => { heard.stages.push(s); }, onFound: (f) => { heard.found.push({ ...f, at: Date.now() - began }); }, ...p });
    done.catch(() => {}); // each test looks at how it ended for itself
    return { ...heard, done };
  }
  const stopped = { name: 'AbortError' };

  it('finds what the sample has, and leaves its findings just as they were', async () => {
    const report = await play({ pace: 0, at: NOW }).done;
    expect(ScanReport.parse(report)).toEqual(report);
    const after = mergeScan(live, report);
    expect(suggestions(site, after).map((s) => s.id)).toEqual(suggestions(site, live).map((s) => s.id));
    expect(after.hosts.map((h) => [h.key, h.online, h.firstSeen])).toEqual(live.hosts.map((h) => [h.key, h.online, h.firstSeen]));
    expect(after.switches).toEqual(live.switches.map((v) => ({ ...v, readAt: NOW })));
    expect(report.hosts.length).toBeGreaterThan(30);
  });
  it('takes no time at all when asked not to, but still goes through every step', async () => {
    const timer = vi.spyOn(globalThis, 'setTimeout');
    const { done, stages, found } = play({ pace: 0 });
    const report = await done;
    expect(timer).not.toHaveBeenCalled();
    expect([report.startedAt, report.finishedAt]).toEqual([NOW, NOW]);
    expect(found).toHaveLength(report.hosts.length);
    for (const [i, id] of STAGES.entries()) expect([...new Set(stages.map((s) => s[i].state))], id).toEqual(id === 'network' ? ['running', 'done'] : ['waiting', 'running', 'done']);
  });
  it('lasts about eight seconds, with one step starting before the last is over', async () => {
    const { done, stages, found } = play({ at: NOW });
    await vi.advanceTimersByTimeAsync(7900);
    expect(stages.at(-1)!.at(-1)!.state).toBe('running');
    await vi.advanceTimersByTimeAsync(200);
    const report = await done;
    expect(Date.parse(report.finishedAt) - Date.parse(report.startedAt)).toBe(8000);
    expect(stages.length).toBeGreaterThan(60);
    expect(stages.some((s) => s.filter((x) => x.state === 'running').length > 1)).toBe(true);
    expect(stages.at(-1)).toEqual(report.stages);
    for (const s of stages) expect(s.map((x) => x.id)).toEqual(STAGES);
    for (const i of STAGES.keys()) {
      const progress = stages.map((s) => s[i].progress);
      expect(progress).toEqual([...progress].sort((a, b) => a - b));
      expect([progress[0] < 1, progress.at(-1)]).toEqual([true, 1]);
    }
    expect(found.map((f) => f.key)).toEqual(report.hosts.map((h) => h.key));
    expect(found.map((f) => f.total)).toEqual(found.map((_, i) => i + 1));
    expect(new Set(found.map((f) => f.label)).size).toBe(found.length);
    expect(new Set(found.map((f) => f.at)).size).toBeGreaterThan(12); // in dribs and drabs, not all at once
    expect(found.at(-1)!.at).toBeLessThan(3300);
  });
  it('says how it is getting on, in numbers that agree with what it has found', async () => {
    const { done, stages, found } = play();
    await vi.advanceTimersByTimeAsync(2000);
    const soFar = `Calling 254 addresses, ${found.length} answered so far`;
    expect(stages.at(-1)![1]).toMatchObject({ id: 'sweep', state: 'running', note: soFar });
    expect(found.length).toBeGreaterThan(5);
    await vi.advanceTimersByTimeAsync(7000);
    const { hosts } = await done;
    expect(stages.at(-1)!.map((s) => s.note)).toEqual([
      'On 10.20.0.0/24', `${hosts.length} answered`, expect.stringMatching(/^\d+ hardware addresses, \d+ makers$/), expect.stringMatching(/^\d+ of \d+ devices gave a name$/),
      expect.stringMatching(/^\d+ devices with something open$/), expect.stringMatching(/^3 switches, \d+ ports in use$/), expect.stringMatching(/^\d+ devices matched to a port$/), `${hosts.length} of ${hosts.length} devices recognised`,
    ]);
  });
  it('goes at whatever pace it is given', async () => {
    const { done } = play({ pace: 0.25, at: NOW });
    await vi.advanceTimersByTimeAsync(2100);
    expect((await done).finishedAt).toBe('2026-12-23T08:30:02.000Z');
  });
  it('does not start when it has already been stopped', async () => {
    const { done, stages, found } = play({ signal: AbortSignal.abort() });
    await expect(done).rejects.toMatchObject(stopped);
    await expect(done).rejects.toBeInstanceOf(DOMException);
    expect([stages.length, found.length]).toEqual([0, 0]);
  });
  it('stops as soon as it is asked, and leaves nothing running', async () => {
    const stop = new AbortController();
    const { done, stages } = play({ signal: stop.signal });
    await vi.advanceTimersByTimeAsync(1500);
    stop.abort();
    await expect(done).rejects.toMatchObject(stopped);
    expect(vi.getTimerCount()).toBe(0);
    const heard = stages.length;
    await vi.advanceTimersByTimeAsync(9000);
    expect(stages).toHaveLength(heard);
  });
  it('stops when whoever is listening stops it, even with no waiting in between', async () => {
    for (const pace of [0, 1]) {
      const stop = new AbortController();
      const found: number[] = [];
      const done = playScan({ pace, signal: stop.signal, onStages: () => {}, onFound: ({ total }) => { found.push(total); if (total === 3) stop.abort(); } });
      done.catch(() => {});
      await vi.advanceTimersByTimeAsync(9000);
      await expect(done).rejects.toMatchObject(stopped);
      expect(found).toEqual([1, 2, 3]);
    }
  });
});
