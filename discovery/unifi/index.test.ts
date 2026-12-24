import { afterEach, describe, expect, it } from 'vitest';
import type { Host } from '../../shared/schema.ts';
import { exampleMac } from '../../test/sim/snmp-switch.ts';
import { brewery, homeMadeCertificate, type SimSite, startUnifi, type UnifiOptions, type UnifiSim } from '../../test/sim/unifi-console.ts';
import { makeHost } from '../hosts.ts';
import type { SwitchView } from '../../shared/schema.ts';
import { askUnifi, testUnifi, type UnifiAnswers, type UnifiLogin } from './index.ts';

const AT = '2026-12-01T01:00:00.000Z';
const host = (mac: string, ip: string): Host => makeHost({ mac, ips: [ip] }, AT);

const running: UnifiSim[] = [];
afterEach(async () => { await Promise.all(running.splice(0).map((s) => s.stop())); });
async function start(o: UnifiOptions = {}): Promise<UnifiSim> { const sim = await startUnifi(o); running.push(sim); return sim; }
const login = (sim: UnifiSim, more: Partial<UnifiLogin> = {}): UnifiLogin => ({ type: 'unifi', name: 'Console', address: sim.address, apiKey: sim.key, allowSelfSigned: true, ...more });
const ask = (sim: UnifiSim, hosts: Host[] = [], more: Partial<UnifiLogin> = {}): Promise<UnifiAnswers> => askUnifi({ hosts, credentials: [login(sim, more)], speed: 'normal' });
const view = (a: UnifiAnswers, name: string): SwitchView => { const v = a.found.find((f) => f.view?.name === name)?.view; if (!v) throw new Error(`No view of ${name}`); return v; };
const port = (a: UnifiAnswers, name: string, index: number): SwitchView['ports'][number] => view(a, name).ports.find((p) => p.index === index)!;

describe('asking a UniFi console', () => {
  it('lists each switch, what is on every port, and how they are wired together', async () => {
    const answers = await ask(await start());
    expect(answers.problems).toEqual([]);
    expect(answers.found.filter((f) => f.view).map((f) => [f.view!.name, f.view!.model, f.view!.ports.length])).toEqual([['UCG Ultra', 'UCG-Ultra', 5], ['Core switch', 'USW-24-PoE', 26], ['Bar switch', 'USW-Lite-8-PoE', 8]]);
    expect(view(answers, 'Core switch')).toMatchObject({ hostKey: '00-00-5e-00-53-02', maker: 'Ubiquiti', source: 'unifi', firmware: '7.1.26.15869' });

    expect(port(answers, 'Core switch', 5)).toEqual({
      index: 5, name: 'Port 5', alias: 'Office printer', number: 5, kind: 'rj45', up: true, enabled: true, speed: 100, maxSpeed: 1000, watts: 0, poe: 'at', vlan: 'Default', macs: [exampleMac(0x33)], neighbour: null, errors: 12,
    });
    expect(port(answers, 'Core switch', 25)).toMatchObject({ name: 'SFP 1', alias: '', number: 25, kind: 'sfp', up: false, speed: null, poe: 'none', watts: null });
    expect(port(answers, 'Bar switch', 2)).toMatchObject({ watts: 4.4, vlan: 'Tills (20)', macs: [exampleMac(0x31)] });

    // Both ends of the cable between the two switches say where it goes.
    expect(port(answers, 'Core switch', 12).neighbour).toEqual({ source: 'unifi', name: 'Bar switch', port: 'Port 8', mac: exampleMac(0x10), ip: '10.20.0.3', about: 'Ubiquiti USW-Lite-8-PoE' });
    expect(port(answers, 'Bar switch', 8).neighbour).toEqual({ source: 'unifi', name: 'Core switch', port: 'Port 12', mac: exampleMac(0x02), ip: '10.20.0.2', about: 'Ubiquiti USW-24-PoE' });
    // A switch that isn't UniFi, but announces itself.
    expect(port(answers, 'Core switch', 15).neighbour).toEqual({ source: 'lldp', name: 'Dock switch', port: 'gi24', mac: exampleMac(0x40), ip: '', about: '' });
    // Everything past a port is on it, including what is on Wi-Fi, and what is on an access point that joins the first one by radio.
    expect(port(answers, 'Core switch', 3).macs.sort()).toEqual([0x20, 0x23, 0x37, 0x38, 0x39].map(exampleMac));
    expect(port(answers, 'UCG Ultra', 1).macs).toHaveLength(13);
  });

  it('gives people’s own names to devices, and says where each one is', async () => {
    const { hints } = await ask(await start());
    const said = (n: number) => hints.find((h) => h.mac === exampleMac(n));
    expect(said(0x20)).toEqual({ mac: exampleMac(0x20), ip: '10.20.0.117', name: 'Taproom access point', source: 'unifi', maker: 'Ubiquiti', model: 'U7-Pro', system: 'Version 8.0.19.16632', kind: 'access-point', wifiVia: '', because: 'The UniFi console says it is a Wi-Fi access point', online: true });
    expect(said(0x31)).toMatchObject({ name: 'Till 1', ip: '10.20.0.131', kind: null, wifiVia: '', because: 'The UniFi console says it is on port 2 of Bar switch', online: true });
    expect(said(0x33)).toMatchObject({ name: 'OFFICE-PRINTER' }); // nobody named it, so its own name will do
    expect(said(0x37)).toMatchObject({ name: 'Sam’s phone', wifiVia: '00-00-5e-00-53-20', because: 'The UniFi console says it is on Wi-Fi, through Taproom access point' });
    expect(said(0x23)).toMatchObject({ name: 'Shed access point', wifiVia: '00-00-5e-00-53-20' }); // no cable goes there
    expect(said(0x24)).toMatchObject({ name: 'Old access point', online: false });
    expect(said(0x40)).toMatchObject({ name: 'Dock switch', source: 'lldp', because: 'It announces itself to Core switch on port 15' }); // which the console doesn't look after
    expect(hints).toHaveLength(16);
    expect(hints.some((h) => h.name === 'Pat at home')).toBe(false); // on a VPN, not on this network
  });

  it.each(['full', 'official-only'] as const)('never mentions the address a gateway has on the internet (%s)', async (mode) => {
    const answers = await ask(await start({ mode }));
    expect(JSON.stringify(answers)).not.toContain('203.0.113.7');
    expect(answers.hints.find((h) => h.name === 'UCG Ultra')).toMatchObject({ kind: 'firewall', ip: mode === 'full' ? '10.20.0.1' : '' });
  });

  it('calls devices what the scan calls them, however it met them', async () => {
    const hosts = [
      host(exampleMac(0x04), '10.20.0.1'), // a gateway can use another hardware address on this network
      host('', '10.20.0.3'), // seen from the far side of a router
      host(exampleMac(0x20), '10.20.0.99'), // has moved since the console last looked
      host(exampleMac(0x55), '10.20.0.118'), // something else that now has the shed's old address
    ];
    const answers = await ask(await start(), hosts);
    expect(view(answers, 'UCG Ultra').hostKey).toBe('00-00-5e-00-53-04');
    expect(answers.found[0]).toMatchObject({ mac: exampleMac(0x04), own: [0x04, 0x01, 0x03].map(exampleMac) });
    expect(view(answers, 'Bar switch').hostKey).toBe('ip-10-20-0-3');
    expect(port(answers, 'Core switch', 3).neighbour).toMatchObject({ mac: exampleMac(0x20), ip: '10.20.0.99' });
    expect(answers.hints.find((h) => h.name === 'Shed access point')).toMatchObject({ mac: exampleMac(0x23) });
    expect(answers.hints.find((h) => h.name === 'Till 1')!.wifiVia).toBe('');
  });

  it('carries on with less when the key only opens the official half', async () => {
    const answers = await ask(await start({ mode: 'official-only' }));
    expect(answers.problems).toEqual(['The UniFi console at 127.0.0.1 listed its devices, but this key can’t see which port each device is on. To fill that in, turn on SNMP for the switches and add an SNMP login.']);
    expect(port(answers, 'Core switch', 5)).toMatchObject({ up: true, speed: 100, maxSpeed: 1000, poe: 'at', watts: 0, macs: [], neighbour: null, errors: null });
    expect(port(answers, 'Core switch', 3)).toMatchObject({ poe: 'at', watts: null }); // it is powering something, but not how much
    expect(answers.hints.find((h) => h.name === 'Till 1')!.because).toBe('The UniFi console says it is plugged into Bar switch');
    expect(answers.hints.find((h) => h.name === 'Sam’s phone')!.wifiVia).toBe('00-00-5e-00-53-20');
  });

  it.each<[string, UnifiOptions]>([
    ['UniFi Network on a computer of your own', { style: 'self-hosted' }], ['a console without the official half', { mode: 'classic-only' }], ['a console that asks for a breather', { mode: 'busy' }],
  ])('gets the same from %s', async (_, options) => {
    const [usual, other] = await Promise.all([ask(await start()), ask(await start(options))]);
    expect(other.problems).toEqual([]);
    expect(other.hints).toEqual(usual.hints);
    expect(other.found.map((f) => f.view?.ports.map((p) => [p.name, p.up, p.macs, p.neighbour]))).toEqual(usual.found.map((f) => f.view?.ports.map((p) => [p.name, p.up, p.macs, p.neighbour])));
  });

  it('only ever reads, and never repeats the key', async () => {
    const sim = await start({ key: 'sample-key-that-stays-secret' });
    const notes: string[] = [];
    const answers = await askUnifi({ hosts: [], credentials: [login(sim)], speed: 'gentle', onProgress: (_, note) => notes.push(note) });
    expect(new Set(sim.asked.map((a) => a.method))).toEqual(new Set(['GET']));
    expect(sim.asked.some((a) => a.path.includes(sim.key))).toBe(false);
    expect(JSON.stringify([answers, notes, await testUnifi(login(sim)), await testUnifi(login(sim, { address: `127.0.0.1:${sim.port}/${sim.key}` }))])).not.toContain(sim.key);
  });

  it('reads long lists a page at a time', async () => {
    const [site] = brewery();
    const core = site.gear[1];
    const clients = Array.from({ length: 200 }, (_, i) => ({ mac: exampleMac(i + 0x30), name: `Tap ${i + 1}`, on: { mac: core.mac, port: 9 } }));
    const sim = await start({ mode: 'official-only', sites: [{ ...site, clients }] });
    const answers = await ask(sim);
    expect(answers.hints.filter((h) => h.name.startsWith('Tap '))).toHaveLength(200);
    expect(sim.asked.filter((a) => a.path.includes('/clients?')).map((a) => a.path.split('?')[1])).toEqual(['offset=0&limit=200', 'offset=200&limit=200']);
  });

  it('only uses the places that this scan was looking at', async () => {
    const [bar] = brewery();
    const away: SimSite = { ref: 'x7k2p9', name: 'Festival trailer', gear: [{ mac: exampleMac(0x70), ip: '10.20.0.2', name: 'Trailer switch', code: 'USMINI', type: 'usw', version: '2.1.6.762', ports: [{ speed: 1000 }, {}, {}, {}, {}] }], clients: [] };
    const sim = await start({ sites: [away, bar] });
    const here = await ask(sim, [host(exampleMac(0x31), '10.20.0.131')]);
    expect(here.found.map((f) => f.view?.name).filter(Boolean)).toEqual(['UCG Ultra', 'Core switch', 'Bar switch']);
    expect(here.problems).toEqual([]);
    expect(await ask(sim, [host(exampleMac(0x99), '10.20.0.2')])).toEqual({ found: [], hints: [], problems: ['The UniFi console at 127.0.0.1 looks after 2 sites, and none of them match what this scan found.'] });
    expect((await testUnifi(login(sim))).message).toBe('Connected to UniFi Network, 2 sites, 7 UniFi devices, 9 clients. It can see which port each device is on.');
  });

  it('asks every console it was given, and one that fails does not spoil the others', async () => {
    const [good, bad] = [await start(), await start()];
    const answers = await askUnifi({ hosts: [], credentials: [login(bad, { apiKey: 'an-old-key' }), login(good)], speed: 'normal' });
    expect(answers.found).toHaveLength(5);
    expect(answers.problems).toEqual(['The UniFi console at 127.0.0.1 did not accept that key. Make a new one on the console itself, in the Network app under Integrations. If that isn’t in its menu, look in Settings, under Control Plane.']);
    expect(bad.asked).toHaveLength(1); // a refused key isn't tried anywhere else
  });

  it('stops as soon as it is told to', async () => {
    const sim = await start({ mode: 'slow', delay: 4000 });
    const stop = new AbortController();
    const began = performance.now();
    setTimeout(() => stop.abort(), 100);
    await expect(askUnifi({ hosts: [], credentials: [login(sim)], speed: 'normal', signal: stop.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(performance.now() - began).toBeLessThan(1500);
  });
});

describe('trying a UniFi login', () => {
  it('says what it reached and what the key can see', async () => {
    expect(await testUnifi(login(await start()))).toEqual({ ok: true, message: 'Connected to UCG Ultra, 6 UniFi devices, 9 clients. It can see which port each device is on.' });
    expect(await testUnifi(login(await start({ mode: 'official-only' })))).toEqual({ ok: true, message: 'Connected to UCG Ultra, 6 UniFi devices, 9 clients. This key can’t see which port each device is on, so Farend will only get names from it. To fill that in, turn on SNMP for the switches and add an SNMP login.' });
  });

  it('says what is wrong and what to do about it', async () => {
    const sim = await start();
    const message = async (more: Partial<UnifiLogin>, to = sim): Promise<string> => { const r = await testUnifi(login(to, more)); expect(r.ok).toBe(false); return r.message; };
    expect(await message({ apiKey: 'not-the-right-key' })).toBe('The UniFi console at 127.0.0.1 did not accept that key. Make a new one on the console itself, in the Network app under Integrations. If that isn’t in its menu, look in Settings, under Control Plane.');
    expect(await message({ apiKey: 'pasted\nwith a line break' })).toMatch(/did not accept that key/);
    expect(await message({ allowSelfSigned: false })).toBe('The console at 127.0.0.1 has a home-made certificate. Tick “It has its own home-made certificate”, then try again.');
    expect(await message({}, await start({ mode: 'not-unifi' }))).toBe('Something answered at 127.0.0.1, but it isn’t a UniFi console. Check the address, then try again.');
    expect(await message({}, await start({ mode: 'crumbs' }))).toBe('The UniFi console at 127.0.0.1 sent something Farend couldn’t read. Wait a minute, then try again.');
    expect(await message({ address: 'https://unifi.ui.com/consoles' })).toMatch(/^That is Ubiquiti’s cloud site\./);
    expect(await message({ address: '198.51.100.7' })).toMatch(/^That address is out on the internet\./);
    expect(await message({ address: 'the one in the bar' })).toBe('Type the address of the UniFi console, such as 192.168.1.1.');
    await sim.stop();
    running.splice(running.indexOf(sim), 1);
    expect(await message({})).toBe('Nothing answered at 127.0.0.1. Check the address, and that the console is turned on, then try again.');
  });

  it('does not wait for ever', async () => {
    const began = performance.now();
    expect(await testUnifi(login(await start({ mode: 'slow', delay: 60_000 })))).toEqual({ ok: false, message: 'The UniFi console at 127.0.0.1 took too long to answer. Wait a minute, then try again.' });
    expect(performance.now() - began).toBeLessThan(8000);
  });
});

describe('making sure that it is still the same console', () => {
  /** A login that remembers, the way the server keeps one. */
  const kept = (sim: UnifiSim): UnifiLogin & { certificate: string } => {
    const l = { ...login(sim), certificate: '', onCertificate: (c: string) => { l.certificate = c; } };
    return l;
  };
  const scan = (l: UnifiLogin): Promise<UnifiAnswers> => askUnifi({ hosts: [], credentials: [l], speed: 'normal' });
  /** Somebody else answers at the same address. */
  const replace = async (sim: UnifiSim, o: UnifiOptions = {}): Promise<UnifiSim> => {
    await sim.stop();
    running.splice(running.indexOf(sim), 1);
    return start({ port: sim.port, ...o });
  };

  it('remembers its certificate the first time the login works, in a test or in a scan', async () => {
    const sim = await start();
    const [tested, scanned] = [kept(sim), kept(sim)];
    expect(await testUnifi(tested)).toMatchObject({ ok: true });
    expect(tested.certificate).toMatch(new RegExp(`^${sim.port} [0-9a-f]{64}$`));
    expect((await scan(scanned)).problems).toEqual([]);
    expect(scanned.certificate).toBe(tested.certificate);
    expect((await scan(scanned)).found).toHaveLength(5);
  });

  it('learns nothing from an answer that wasn’t right', async () => {
    const [refusing, other] = [kept(await start({ key: 'another-key' })), kept(await start({ mode: 'not-unifi' }))];
    refusing.apiKey = 'sample-unifi-key';
    for (const l of [refusing, other]) { expect((await testUnifi(l)).ok).toBe(false); await scan(l); expect(l.certificate).toBe(''); }
  });

  it('never sends the key to anything else that answers there', async () => {
    const l = kept(await start());
    await testUnifi(l);
    const before = l.certificate;
    const other = await replace(running[0]);
    expect((await scan(l)).problems).toEqual(['The UniFi console at 127.0.0.1 has a different certificate from the one it had when its login was saved, so Farend didn’t send it the key. If someone has reset or replaced the console, an admin can test that login under “Switches and consoles” and accept the new certificate. If not, find out what is answering there.']);
    expect(await testUnifi(l)).toEqual({ ok: false, changed: true, message: 'The console at 127.0.0.1 has a different certificate from the one it had before, so Farend didn’t send it the key. That is normal once a console has been reset or replaced. If it hasn’t been, something else may be answering in its place.' });
    expect(other.met()).toBeGreaterThan(0);
    expect(other.asked).toEqual([]); // not even a question without the key
    expect(l.certificate).toBe(before);
    expect(await testUnifi({ ...l, certificate: '' })).toMatchObject({ ok: true }); // once somebody has said that it is all right
    expect(l.certificate).not.toBe(before);
    expect((await scan(l)).problems).toEqual([]);
  });

  it('knows it again after it has renewed its certificate', async () => {
    const sim = await start();
    const l = kept(sim);
    await testUnifi(l);
    const renewed = homeMadeCertificate(30, sim.papers.key);
    expect(renewed.cert).not.toBe(sim.papers.cert);
    await replace(sim, { papers: renewed });
    expect(await testUnifi(l)).toMatchObject({ ok: true });
  });

  it('asks nowhere else on that computer once it knows where the console is', async () => {
    const l = kept(await start());
    await testUnifi(l);
    const [port, print] = l.certificate.split(' ');
    const bare = { ...l, address: '127.0.0.1' }; // so that the usual places would be tried
    expect((await testUnifi(bare)).ok).toBe(true);
    expect(await testUnifi({ ...bare, certificate: `${Number(port) + 1} ${print}` })).toMatchObject({ ok: false, message: expect.stringMatching(/^Nothing answered at/) });
  });

  it('leaves a proper certificate to the usual checks', async () => {
    const sim = await start();
    const l = { ...kept(sim), allowSelfSigned: false };
    expect((await testUnifi(l)).message).toMatch(/has a home-made certificate/);
    expect(sim.asked).toEqual([]);
  });
});
