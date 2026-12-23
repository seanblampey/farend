// The two gentlest things to do with a TCP port: see whether it is open, and hear what it says first.
import { connect } from 'node:net';
import { mayKnock, mayTalk } from './doors.ts';
import type { System } from './system.ts';

type Ports = Pick<System, 'port'>;

/** 'refused' still proves there is a device; 'silent' proves nothing. */
export type Knock = 'open' | 'refused' | 'silent';

/** Opens and closes a connection without sending a byte. */
export function knock(system: Ports, ip: string, port: number, timeout: number, signal?: AbortSignal): Promise<Knock> {
  const real = mayKnock(port) ? system.port(ip, port, 'tcp') : 0;
  if (!real || signal?.aborted) return Promise.resolve('silent');
  return new Promise((resolve) => {
    const socket = connect({ host: ip, port: real });
    const finish = (result: Knock): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', giveUp);
      socket.destroy();
      resolve(result);
    };
    const giveUp = (): void => finish('silent');
    const timer = setTimeout(giveUp, timeout);
    signal?.addEventListener('abort', giveUp, { once: true });
    socket.once('connect', () => finish('open'));
    socket.on('error', (e: NodeJS.ErrnoException) => finish(e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET' ? 'refused' : 'silent'));
  });
}

const LONGEST_LINE = 512;

/** The first line a device sends to anyone who connects. We never answer it. */
export function overhear(system: Ports, ip: string, port: number, timeout: number, signal?: AbortSignal): Promise<string> {
  if (!mayTalk(port) || signal?.aborted) return Promise.resolve('');
  return new Promise((resolve) => {
    const socket = connect({ host: ip, port: system.port(ip, port, 'tcp') });
    let heard = '';
    const finish = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      socket.destroy();
      resolve(heard.split(/\r?\n/)[0].slice(0, LONGEST_LINE));
    };
    const timer = setTimeout(finish, timeout);
    signal?.addEventListener('abort', finish, { once: true });
    socket.on('data', (d) => { heard += d.toString('latin1'); if (heard.includes('\n') || heard.length > LONGEST_LINE) finish(); });
    socket.on('error', finish);
    socket.on('close', finish);
  });
}
