import { afterEach, describe, expect, it } from 'vitest';
import { inCidr } from '../../shared/addresses.ts';
import { BREWERY, type Device, type Sim, startSim } from '../../test/sim/devices.ts';
import type { System } from '../net/system.ts';
import { bestName } from './choose.ts';
import type { Clue } from './clues.ts';
import { type Names, askNames } from './index.ts';

let sim: Sim;
afterEach(async () => { await sim.stop(); });

const LIVE = BREWERY.filter((d) => !d.asleep).map((d) => d.ip);
async function ask(devices: Device[] = BREWERY, change: Partial<System> = {}, live = LIVE, signal?: AbortSignal): Promise<Names & { progress: number[]; early: Clue[] }> {
  sim = await startSim(devices, change);
  const progress: number[] = [];
  const early: Clue[] = [];
  const names = await askNames({
    system: sim.system, live, wanted: (ip) => inCidr(ip, '127.0.1.0/28'), adapters: await sim.system.adapters(), gateways: ['127.0.1.1'], speed: 'normal', signal,
    onClue: (c) => early.push(c), onProgress: (p) => progress.push(p),
  });
  return { ...names, progress, early };
}
const name = (clues: Clue[], n: number): string => bestName(clues.filter((c) => c.ip === `127.0.1.${n}` && c.name).map((c) => ({ source: c.source, name: c.name })));
const NAMES = { 1: 'sbc-gw', 2: 'sbc-core', 3: 'Taproom access point', 4: 'sbc-nas', 5: 'Office printer', 6: 'ACCOUNTS-PC', 7: 'Taproom camera', 8: 'recorder', 9: 'Menu screen', 10: 'Music player', 12: 'Cold store thermometer' };

describe('asking a whole network for names', () => {
  it('finds the name people know each device by', async () => {
    const { clues, late, progress, early } = await ask();
    for (const [n, expected] of Object.entries(NAMES)) expect([n, name(clues, Number(n))]).toEqual([n, expected]);
    expect(late).toEqual(['127.0.1.11']); // the tablet slept through the sweep
    expect(name(clues, 11)).toBe('Taproom iPad');
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(new Set(early.map((c) => c.ip)).size).toBe(12);
    expect(sim.trespasses).toEqual([]);
    expect(sim.connections()).toBe(0);
  });
  it('finds them all by asking directly when a firewall eats answers to group questions', async () => {
    const { clues, late } = await ask(BREWERY, { groups: null });
    for (const [n, expected] of Object.entries(NAMES)) expect([n, name(clues, Number(n))]).toEqual([n, expected]);
    expect(late).toEqual([]);
  });
  it('asks again for whatever a brief answer left out', async () => {
    const { clues } = await ask(BREWERY.filter((d) => d.brief).map((d) => ({ ...d, upnp: undefined })), {}, ['127.0.1.9']);
    expect(clues.find((c) => c.model)).toMatchObject({ name: 'Menu screen', maker: 'Samsung', model: 'QN55Q80TAFXZA' });
  });
  it('fetches each description once, and never from anywhere but the device', async () => {
    const liar: Device = { ip: '127.0.1.9', mac: '00:00:5e:00:53:09', upnp: { port: 9197, friendlyName: 'x', manufacturer: 'x', modelName: 'x' } };
    await ask([liar]);
    expect(sim.requests).toEqual(['GET 127.0.1.9:9197/description.xml']);
  });
  it('ignores answers from addresses nobody asked about, and never visits them', async () => {
    const { clues, late } = await ask([{
      ip: '127.0.1.40', mac: '00:00:5e:00:53:28', host: 'elsewhere', mdns: [{ type: '_http._tcp', label: 'elsewhere', port: 80 }],
      upnp: { port: 9197, friendlyName: 'Lounge TV', manufacturer: 'x', modelName: 'x' }, wsd: { types: 'wsdp:Device pub:Computer', computer: 'FRONT-DESK' },
    }], {}, []);
    expect([clues, late, sim.requests]).toEqual([[], [], []]);
  });
  it('stops at once and closes everything', async () => {
    const before = process.getActiveResourcesInfo().filter((r) => /UDP|TCP|Timeout/.test(r)).length;
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 120);
    const start = Date.now();
    await expect(ask(BREWERY, { patience: 5 }, LIVE, stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - start).toBeLessThan(1000);
    await sim.stop();
    await expect.poll(() => process.getActiveResourcesInfo().filter((r) => /UDP|TCP|Timeout/.test(r)).length).toBeLessThanOrEqual(before);
    sim = await startSim([]);
  });
});
