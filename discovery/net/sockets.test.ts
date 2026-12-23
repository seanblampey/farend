import { createSocket } from 'node:dgram';
import { type AddressInfo, createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { knock, overhear } from './tcp.ts';
import { openMailbox } from './udp.ts';

const same = { port: (_ip: string, port: number) => port, home: '127.0.0.1' };
const open: Server[] = [];
const serve = async (onConnect: (s: import('node:net').Socket) => void, host = '127.0.1.1'): Promise<number> => {
  const server = createServer((s) => { s.on('error', () => {}); onConnect(s); });
  open.push(server);
  await new Promise<void>((ok) => { server.listen(0, host, ok); });
  return (server.address() as AddressInfo).port;
};
afterEach(async () => { await Promise.all(open.splice(0).map((s) => new Promise((ok) => { s.close(ok); }))); });

describe('knocking on a port', () => {
  it('tells an open door from a closed one, and sends nothing', async () => {
    let heard = 0;
    const port = await serve((s) => { s.on('data', (d) => { heard += d.length; }); });
    expect(await knock(same, '127.0.1.1', port, 1000)).toBe('open');
    expect(await knock(same, '127.0.1.1', 1, 1000)).toBe('refused');
    expect(heard).toBe(0);
  });
  it('will not touch a port on the never list, even when asked', async () => {
    let connects = 0;
    const port = await serve(() => { connects++; });
    const mapped = { port: () => port };
    for (const p of [102, 502, 9101, 47_808]) expect(await knock(mapped, '127.0.1.1', p, 500)).toBe('silent');
    expect(await overhear(mapped, '127.0.1.1', 9100, 200)).toBe('');
    expect(connects).toBe(0);
    expect(await knock(mapped, '127.0.1.1', 9100, 500)).toBe('open');
  });
  it('gives up when stopped', async () => {
    const stop = new AbortController();
    stop.abort();
    expect(await knock(same, '127.0.1.1', 1, 1000, stop.signal)).toBe('silent');
  });
});

describe('listening to what a device says first', () => {
  it('reads one line and never replies', async () => {
    let heard = 0;
    const port = await serve((s) => { s.on('data', (d) => { heard += d.length; }); s.write('SSH-2.0-OpenSSH_9.6\r\nmore'); });
    expect(await overhear(same, '127.0.1.1', port, 1000)).toBe('SSH-2.0-OpenSSH_9.6');
    expect(heard).toBe(0);
  });
  it('does not wait for ever, or read for ever', async () => {
    const quiet = await serve(() => {});
    const flood = await serve((s) => { const more = (): void => { while (!s.destroyed && s.write('x'.repeat(4096))); }; s.on('drain', more); more(); });
    const at = performance.now();
    expect(await overhear(same, '127.0.1.1', quiet, 150)).toBe('');
    expect((await overhear(same, '127.0.1.1', flood, 1000)).length).toBeLessThanOrEqual(512);
    expect(await overhear(same, '127.0.1.1', 1, 1000)).toBe('');
    expect(performance.now() - at).toBeLessThan(1500);
  });
});

describe('datagrams', () => {
  it('sends, and hears answers with who they came from', async () => {
    const echo = createSocket('udp4');
    echo.on('message', (d, from) => echo.send(Buffer.concat([Buffer.from('re: '), d]), from.port, from.address));
    await new Promise<void>((ok) => { echo.bind(0, '127.0.1.2', ok); });
    const heard: string[] = [];
    const box = (await openMailbox(same, { onMail: (from, data) => heard.push(`${from} ${data}`) }))!;
    expect(await box.send(Buffer.from('hello'), '127.0.1.2', echo.address().port)).toBe(true);
    await expect.poll(() => heard).toEqual(['127.0.1.2 re: hello']);
    await box.close();
    await box.close(); // twice is fine
    echo.close();
  });
  it('shrugs off refusals, forbidden ports and mail after closing', async () => {
    const box = (await openMailbox(same, {}))!;
    expect(await box.send(Buffer.alloc(0), '127.0.1.2', 1)).toBe(true); // nobody there: the answer is an ICMP message we ignore
    expect(await box.send(Buffer.from('x'), '127.0.1.2', 9100)).toBe(false);
    expect(await box.send(Buffer.from('x'), '127.0.1.2', 47_808)).toBe(false);
    await box.close();
    expect(await box.send(Buffer.from('x'), '127.0.1.2', 9)).toBe(false);
  });
  it('reports a port or address it can’t have as null rather than failing', async () => {
    expect(await openMailbox(same, { address: '192.0.2.1' })).toBeNull(); // not this computer
    const taken = createSocket('udp4');
    await new Promise<void>((ok) => { taken.bind(0, same.home, ok); });
    expect(await openMailbox(same, { port: taken.address().port })).toBeNull();
    taken.close();
  });
});
