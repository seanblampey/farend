import { type RequestListener, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { BREWERY, type Device, type Sim, mac, startSim } from '../../test/sim/devices.ts';
import type { Clue } from '../names/clues.ts';
import type { System } from '../net/system.ts';
import { systemFromGreeting, tryDoors } from './doors.ts';
import { lookAtPage, titleOf } from './web.ts';

const closing: (() => Promise<unknown> | unknown)[] = [];
afterEach(async () => { for (const c of closing.splice(0)) await c(); });

async function look(devices: Device[], speed: 'gentle' | 'normal' = 'normal', signal?: AbortSignal): Promise<{ sim: Sim; clues: Clue[]; notes: string[] }> {
  const sim = await startSim(devices);
  closing.push(sim.stop);
  const notes: string[] = [];
  const clues = await tryDoors({ system: sim.system, hosts: devices.map((d) => ({ ip: d.ip, maker: d.maker ?? '', near: true })), speed, signal, onClue: () => {}, onProgress: (_p, n) => notes.push(n) });
  return { sim, clues, notes };
}
const ports = (clues: Clue[], n: number): number[] => clues.filter((c) => c.ip === `127.0.1.${n}`).flatMap((c) => c.services.map((s) => s.port));
const device = (d: Partial<Device>): Device => ({ ip: '127.0.1.7', mac: mac(7), ...d });

describe('looking at open doors', () => {
  it('finds what is open, what is behind it, and the page to manage it', async () => {
    const { sim, clues, notes } = await look(BREWERY);
    expect(ports(clues, 1)).toEqual([22, 80, 443]);
    expect(ports(clues, 5)).toEqual([80, 515, 631, 9100]);
    expect(ports(clues, 6)).toEqual([445, 3389]);
    expect(ports(clues, 12)).toEqual([]);
    const nas = clues.filter((c) => c.ip === '127.0.1.4');
    expect(nas.flatMap((c) => c.services).find((s) => s.port === 5000)).toEqual({ port: 5000, proto: 'tcp', name: 'Web page', detail: 'sbc-nas - Synology DiskStation' });
    expect(nas.flatMap((c) => c.services).find((s) => s.port === 22)).toMatchObject({ name: 'Remote login', detail: 'OpenSSH_8.2' });
    expect(clues.filter((c) => c.ip === '127.0.1.1' && c.link).map((c) => c.link)).toEqual(['https://127.0.1.1/']);
    expect(clues.find((c) => c.ip === '127.0.1.13')?.said).toEqual(['Yealink T46U Phone', '00005e00530d']);
    expect(notes.at(-1)).toMatch(/^Looked at 13 devices, \d+ with something open$/);
    expect(sim.trespasses).toEqual([]); // nothing sent to 9100, no machinery touched
    await expect.poll(sim.connections).toBe(0);
  });
  it('is slower but just as thorough when gentle', async () => {
    const { clues, sim } = await look(BREWERY.slice(3, 5), 'gentle');
    expect([ports(clues, 4), ports(clues, 5)]).toEqual([[22, 445, 548, 5000], [80, 515, 631, 9100]]);
    expect(sim.trespasses).toEqual([]);
  });
  it('only looks at the web page of industrial equipment', async () => {
    const { clues } = await look([device({ maker: 'Rockwell Automation', open: [22, 445], web: { 80: { title: 'CompactLogix 5380' } } })]);
    expect(ports(clues, 7)).toEqual([80]);
  });
  it('does not believe a firewall that opens every door', async () => {
    const all = [80, 443, 8080, 8443, 22, 23, 445, 548, 3389, 5900, 515, 631, 9100, 554, 5060, 8008, 8009, 5000, 5001, 8006, 8123, 32_400, 1883, 8291, 62_078];
    expect((await look([device({ open: all })])).clues).toEqual([]);
  });
  it('stops at once', async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(look(BREWERY, 'normal', stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('reading a page', () => {
  async function serve(handler: RequestListener): Promise<System> {
    const s = createServer(handler);
    await new Promise<void>((ok) => { s.listen(0, '127.0.1.7', ok); });
    closing.push(() => new Promise((ok) => { s.close(ok); s.closeAllConnections(); }));
    return { port: () => (s.address() as AddressInfo).port } as unknown as System;
  }
  it('follows a redirect on the same device, and stops at one that leads away', async () => {
    const asked: string[] = [];
    const system = await serve((q, r) => {
      asked.push(q.url!);
      if (q.url === '/') r.writeHead(302, { location: '/login.html' }).end();
      else r.end('<title>HP LaserJet Pro M404n</title>');
    });
    expect((await lookAtPage(system, '127.0.1.7', 80))?.clue).toMatchObject({ name: 'HP LaserJet Pro M404n', link: 'http://127.0.1.7/' });
    expect(asked).toEqual(['/', '/login.html']);
    const away = await serve((q, r) => { asked.push(`away ${q.url}`); r.writeHead(302, { location: 'http://192.0.2.7/' }).end('<title>Moved</title>'); });
    await lookAtPage(away, '127.0.1.7', 80);
    expect(asked.slice(2)).toEqual(['away /']);
  });
  it('never follows a redirect to a printer’s raw port or to machinery', async () => {
    let calls = 0;
    const system = await serve((_q, r) => { calls++; r.writeHead(302, { location: 'http://127.0.1.7:9100/' }).end(); });
    await lookAtPage(system, '127.0.1.7', 80);
    expect(calls).toBe(1);
  });
  it('follows a redirect written into the page, and gives up on a circle', async () => {
    let calls = 0;
    const system = await serve((_q, r) => { calls++; r.end('<html><head><meta http-equiv="refresh" content="0; url=/index.asp"></head></html>'); });
    await lookAtPage(system, '127.0.1.7', 80);
    expect(calls).toBe(3);
  });
  it('uses the name of the locked area when there is no page to see', async () => {
    const system = await serve((_q, r) => { r.writeHead(401, { 'www-authenticate': 'Basic realm="NETGEAR GS110TP"' }).end('<title>401 Unauthorized</title>'); });
    expect((await lookAtPage(system, '127.0.1.7', 80))?.clue).toMatchObject({ name: '', said: ['401 Unauthorized', 'NETGEAR GS110TP'], services: [{ detail: 'NETGEAR GS110TP' }] });
  });
  it('does not take an error for a name', async () => {
    const system = await serve((_q, r) => { r.writeHead(403).end('<title>403 Only for people from the brewery</title>'); });
    expect((await lookAtPage(system, '127.0.1.7', 80))?.clue).toMatchObject({ name: '', services: [{ detail: '403 Only for people from the brewery' }] });
  });
  it('reads titles in any state', () => {
    expect(['<TITLE>\n FRITZ!Box 7590 \n</TITLE>', '<title lang="en">Tom &amp; Jerry</title>', '<title></title>', '<title>cut sho', 'no title', `<title>${'x'.repeat(900)}`].map((h) => titleOf(h).slice(0, 20)))
      .toEqual(['FRITZ!Box 7590', 'Tom & Jerry', '', 'cut sho', '', 'x'.repeat(20)]);
  });
  it('knows systems by their greeting', () => {
    expect(['SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13.5', 'SSH-2.0-OpenSSH_for_Windows_9.5', 'SSH-2.0-ROSSSH', 'SSH-2.0-OpenSSH_9.9', 'Ubuntu says hello'].map(systemFromGreeting)).toEqual(['Ubuntu Linux', 'Windows', 'RouterOS', '', '']);
  });
});
