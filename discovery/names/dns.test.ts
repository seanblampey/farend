import { type RemoteInfo, type Socket, createSocket } from 'node:dgram';
import { type Answer, decode, encode } from 'dns-packet';
import { afterEach, describe, expect, it } from 'vitest';
import type { System } from '../net/system.ts';
import { reverseLookups } from './dns.ts';

const open: Socket[] = [];
/** A name server on loopback that knows a few addresses. */
async function server(answer: (name: string) => string | null | 'silence'): Promise<{ port: number; asked: string[] }> {
  const s = createSocket('udp4');
  const asked: string[] = [];
  s.on('message', (data: Buffer, from: RemoteInfo) => {
    const q = decode(data);
    const question = q.questions![0];
    asked.push(question.name);
    const name = answer(question.name);
    if (name === 'silence') return;
    const answers: Answer[] = name ? [{ type: 'PTR', name: question.name, data: name, ttl: 5 }] : [];
    s.send(encode({ type: 'response', id: q.id, flags: name ? 0 : 3, questions: q.questions, answers }), from.port, from.address);
  });
  await new Promise<void>((ok) => { s.bind(0, '127.0.0.1', ok); });
  open.push(s);
  return { port: s.address().port, asked };
}
afterEach(() => { for (const s of open.splice(0)) s.close(); });

const system = (port: number, patience = 0.1): Pick<System, 'resolversFor' | 'port' | 'patience'> => ({ resolversFor: () => [], port: () => port, patience });
const ips = (n: number): string[] => Array.from({ length: n }, (_, i) => `10.20.0.${i + 1}`);

describe('asking the network who an address belongs to', () => {
  it('uses the router’s own name server', async () => {
    const s = await server((n) => (n === '5.0.20.10.in-addr.arpa' ? 'sbc-nas.brewery.example' : null));
    const clues = await reverseLookups({ system: system(s.port), ips: ips(6), gateways: ['127.0.0.1'] });
    expect(clues.map((c) => [c.ip, c.source, c.name])).toEqual([['10.20.0.5', 'dns', 'sbc-nas.brewery.example']]);
    expect(s.asked).toHaveLength(6);
  });
  it('also uses this computer’s name servers, and does not ask twice once it knows', async () => {
    const router = await server(() => null);
    const other = await server((n) => (n.startsWith('2.') ? 'front-desk' : null));
    const clues = await reverseLookups({ system: { ...system(router.port), resolversFor: () => [`127.0.0.1:${other.port}`] }, ips: ips(3), gateways: ['127.0.0.1'] });
    expect(clues.map((c) => c.name)).toEqual(['front-desk']);
  });
  it('gives up quickly on a server that never answers', async () => {
    const s = await server(() => 'silence');
    const start = Date.now();
    expect(await reverseLookups({ system: system(s.port), ips: ips(200), gateways: ['127.0.0.1'] })).toEqual([]);
    expect(s.asked.length).toBeLessThan(40);
    expect(Date.now() - start).toBeLessThan(3000);
  });
  it('does not believe one name for everybody', async () => {
    const s = await server(() => 'captive.example');
    expect(await reverseLookups({ system: system(s.port), ips: ips(10), gateways: ['127.0.0.1'] })).toEqual([]);
  });
  it('does nothing without a server, and stops at once when asked', async () => {
    expect(await reverseLookups({ system: system(1), ips: ips(3), gateways: [] })).toEqual([]);
    const s = await server(() => 'silence');
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 50);
    const start = Date.now();
    await expect(reverseLookups({ system: system(s.port, 5), ips: ips(50), gateways: ['127.0.0.1'], signal: stop.signal })).rejects.toThrow('stopped');
    expect(Date.now() - start).toBeLessThan(700);
  });
});
