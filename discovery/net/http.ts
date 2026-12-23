// One small, careful request for a page: this address only, few bytes, a short wait, and any certificate will do,
// because equipment on private networks signs its own.
import { constants } from 'node:crypto';
import { type IncomingMessage, request as plainRequest } from 'node:http';
import { request as secureRequest } from 'node:https';
import type { TLSSocket } from 'node:tls';
import { gunzipSync, inflateSync, constants as zlib } from 'node:zlib';
import { decode } from '../names/text.ts';
import { mayTalk } from './doors.ts';
import type { System } from './system.ts';

export type Door = { ip: string; port: number; secure: boolean };
export type Page = {
  status: number;
  /** Lower-case names. */
  headers: Record<string, string>;
  /** As much as we were willing to read. */
  body: string;
  /** Names on its certificate, the main one first. */
  certificate: string[];
};
export type Asking = {
  path?: string;
  method?: 'GET' | 'POST';
  body?: string;
  type?: string;
  timeout: number;
  /** Bytes of the page to read. The rest is never fetched. */
  limit?: number;
  signal?: AbortSignal;
};

const MOST_UNPACKED = 256 * 1024;

function unpack(body: Buffer, encoding: string): Buffer {
  const packed = encoding === 'gzip' || (body[0] === 0x1f && body[1] === 0x8b); // tiny devices send gzip to everyone
  if (!packed && encoding !== 'deflate') return body;
  try {
    const o = { finishFlush: zlib.Z_SYNC_FLUSH, maxOutputLength: MOST_UNPACKED }; // half a page is fine, a zip bomb is not
    return packed ? gunzipSync(body, o) : inflateSync(body, o);
  } catch { return Buffer.alloc(0); }
}

function certificateNames(socket: TLSSocket): string[] {
  const cert = socket.getPeerCertificate?.();
  const main = [cert?.subject?.CN ?? []].flat();
  const others = [...(cert?.subjectaltname ?? '').matchAll(/DNS:([^,\s]+)/g)].map((m) => m[1]);
  return [...new Set([...main, ...others])].slice(0, 8);
}

/** null when nothing sensible came back. Never throws, never follows a redirect. */
export function getPage(system: Pick<System, 'port'>, door: Door, o: Asking): Promise<Page | null> {
  const { path = '/', method = 'GET', body = '', timeout, limit = 64 * 1024, signal } = o;
  if (!mayTalk(door.port) || signal?.aborted || !/^\/[\x21-\x7e]*$/.test(path)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const usual = door.secure ? 443 : 80;
    let reply: IncomingMessage | null = null;
    let certificate: string[] = [];
    const parts: Buffer[] = [];
    let size = 0;
    const finish = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      asking.destroy();
      if (!reply) return resolve(null);
      const headers = Object.fromEntries(Object.entries(reply.headers).map(([k, v]) => [k, String(v)]));
      resolve({ status: reply.statusCode ?? 0, headers, body: decode(unpack(Buffer.concat(parts), headers['content-encoding'] ?? '')), certificate });
    };
    const options = {
      host: door.ip, port: system.port(door.ip, door.port, 'tcp'), path, method, agent: false as const, insecureHTTPParser: true, maxHeaderSize: 16 * 1024,
      headers: {
        host: door.port === usual ? door.ip : `${door.ip}:${door.port}`, 'user-agent': 'Farend', accept: '*/*', 'accept-encoding': 'identity', connection: 'close',
        ...(method === 'POST' ? { 'content-type': o.type ?? 'text/plain', 'content-length': String(Buffer.byteLength(body)) } : {}),
      },
    };
    const asking = door.secure
      // Old equipment speaks old TLS. We send it nothing secret, so an old lock is better than no answer.
      ? secureRequest({ ...options, rejectUnauthorized: false, minVersion: 'TLSv1', ciphers: 'DEFAULT:@SECLEVEL=0', secureOptions: constants.SSL_OP_LEGACY_SERVER_CONNECT })
      : plainRequest(options);
    const timer = setTimeout(finish, timeout);
    signal?.addEventListener('abort', finish, { once: true });
    asking.on('error', finish);
    asking.on('socket', (socket) => socket.once('secureConnect', () => { certificate = certificateNames(socket as TLSSocket); }));
    asking.on('response', (r) => {
      reply = r;
      r.on('data', (d: Buffer) => { parts.push(d.subarray(0, limit - size)); size += d.length; if (size >= limit) finish(); });
      r.on('end', finish);
      r.on('error', finish);
      r.on('close', finish);
    });
    asking.end(body || undefined);
  });
}
