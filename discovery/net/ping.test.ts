import { describe, expect, it } from 'vitest';
import { findCommand, run } from './command.ts';
import { pingArgs, readPing, readTtl, realPing } from './ping.ts';

const LINUX = 'PING 10.20.0.1 (10.20.0.1) 56(84) bytes of data.\n64 bytes from 10.20.0.1: icmp_seq=1 ttl=64 time=0.437 ms\n\n--- 10.20.0.1 ping statistics ---\n1 packets transmitted, 1 received, 0% packet loss, time 0ms\nrtt min/avg/max/mdev = 0.437/0.437/0.437/0.000 ms\n';
const BUSYBOX = 'PING 10.20.0.1 (10.20.0.1): 56 data bytes\n64 bytes from 10.20.0.1: seq=0 ttl=64 time=12.5 ms\n';
const MAC = 'PING 10.20.0.1 (10.20.0.1): 56 data bytes\n64 bytes from 10.20.0.1: icmp_seq=0 ttl=64 time=1.873 ms\n\n--- 10.20.0.1 ping statistics ---\n1 packets transmitted, 1 packets received, 0.0% packet loss\n';
const windows = (reply: string): string => `\r\nPinging 10.20.0.1 with 32 bytes of data:\r\n${reply}\r\n\r\nPing statistics for 10.20.0.1:\r\n    Packets: Sent = 1, Received = 1, Lost = 0 (0% loss),\r\n`;

describe('ping', () => {
  it('asks once, by number, in the way each operating system likes', () => {
    expect(pingArgs('linux', '10.20.0.1', 1000)).toEqual(['-n', '-c', '1', '-W', '1', '10.20.0.1']);
    expect(pingArgs('darwin', '10.20.0.1', 800)).toEqual(['-n', '-c', '1', '-W', '800', '-t', '1', '10.20.0.1']);
    expect(pingArgs('win32', '10.20.0.1', 1000)).toEqual(['-n', '1', '-w', '1000', '10.20.0.1']);
  });
  it('reads how long the answer took', () => {
    expect(readPing('linux', 0, LINUX)).toBe(0.437);
    expect(readPing('linux', 0, BUSYBOX)).toBe(12.5);
    expect(readPing('darwin', 0, MAC)).toBe(1.873);
    expect(readPing('win32', 0, windows('Reply from 10.20.0.1: bytes=32 time=14ms TTL=64'))).toBe(14);
    expect(readPing('win32', 0, windows('Antwort von 10.20.0.1: Bytes=32 Zeit<1ms TTL=64'))).toBe(1);
    expect(readPing('win32', 0, windows('Réponse de 10.20.0.1\u00a0: octets=32 temps=2 ms TTL=64'))).toBe(2);
  });
  it('reads the time whatever a language calls a millisecond', () => {
    const replies: [string, number][] = [
      ['Ответ от 10.20.0.1: число байт=32 время=21мс TTL=57', 21], ['Ответ от 10.20.0.1: число байт=32 время<1мс TTL=128', 1], ['Вiдповiдь вiд 10.20.0.1: кiлькiсть байтiв=32 час=14мс TTL=62', 14],
      ['Respuesta desde 10.20.0.1: bytes=32 tiempo<1m TTL=128', 1], ['10.20.0.1 からの応答: バイト数 =32 時間 =14ms TTL=64', 14], ['来自 10.20.0.1 的回复: 字节=32 时间=3ms TTL=64', 3],
      ['回覆自 10.20.0.1: 位元組=32 時間<1ms TTL=128', 1], ['10.20.0.1의 응답: 바이트=32 시간=5ms TTL=64', 5],
    ];
    for (const [reply, took] of replies) expect(readPing('win32', 0, windows(reply)), reply).toBe(took);
  });
  it('reads the number the answer still carried, which says a little about the machine', () => {
    expect([LINUX, BUSYBOX, MAC, windows('Reply from 10.20.0.1: bytes=32 time<1ms TTL=128'), windows('Request timed out.')].map(readTtl)).toEqual([64, 64, 64, 128, 0]);
  });
  it('is not fooled by Windows saying it worked when this computer answered itself', () => {
    expect(readPing('win32', 0, windows('Reply from 10.20.0.57: Destination host unreachable.'))).toBeNull();
    expect(readPing('win32', 1, windows('Request timed out.'))).toBeNull();
  });
  it('takes silence as silence', () => {
    expect(readPing('linux', 1, 'PING 10.20.0.9 (10.20.0.9) 56(84) bytes of data.\n\n--- 10.20.0.9 ping statistics ---\n1 packets transmitted, 0 received, 100% packet loss, time 0ms\n')).toBeNull();
    expect(readPing('linux', 2, '')).toBeNull();
    expect(readPing('linux', null, '')).toBeNull();
  });
  it.skipIf(!findCommand('ping'))('really works on this computer’s own loopback address', async () => {
    const ping = await realPing();
    if (!ping) return; // some build machines do not allow it, which is the case it reports as null
    let ttl = 0;
    expect(await ping('127.0.0.1', 1000, undefined, (n) => { ttl = n; })).toBeGreaterThanOrEqual(0);
    expect(ttl).toBeGreaterThan(0);
  });
});

describe('running system commands', () => {
  const node = process.execPath;
  it('finds commands on the PATH and in the usual places, and says when they are missing', () => {
    expect(findCommand('ping', 'linux', { PATH: '/nowhere' }, (p) => p === '/usr/sbin/ping')).toBe('/usr/sbin/ping');
    expect(findCommand('ping', 'linux', { PATH: '/a:/b' }, (p) => p === '/b/ping')).toBe('/b/ping');
    expect(findCommand('arp', 'win32', { SystemRoot: 'C:\\Windows', Path: 'C:\\Tools' }, (p) => p.endsWith('arp.exe'))).toBe('C:\\Windows\\System32\\arp.exe');
    expect(findCommand('ping', 'linux', {}, () => false)).toBeNull();
  });
  it('never throws, whatever happens to the command', async () => {
    expect(await run('/no/such/command', [])).toEqual({ code: null, text: '' });
    expect(await run(node, ['-e', 'console.log("hello"); process.exit(3)'])).toEqual({ code: 3, text: 'hello\n' });
  });
  it('gives up on slow ones and stops at once when the scan is stopped', async () => {
    const at = performance.now();
    expect((await run(node, ['-e', 'setInterval(() => {}, 1000)'], { timeout: 150 })).code).toBeNull();
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 100);
    expect((await run(node, ['-e', 'setInterval(() => {}, 1000)'], { signal: stop.signal })).code).toBeNull();
    expect((await run(node, ['-e', ''], { signal: stop.signal })).code).toBeNull(); // already stopped: not even started
    expect(performance.now() - at).toBeLessThan(3000);
  });
  it('keeps only so much of what a command says', async () => {
    const { text } = await run(node, ['-e', 'const s = "x".repeat(65536); for (let i = 0; i < 200; i++) process.stdout.write(s);'], { limit: 100_000 });
    expect(text.length).toBeLessThan(400_000);
  });
});
