// Asks a UniFi console questions over HTTPS. It only ever reads (GET), and the key goes nowhere but the address people saved.
import { lookup } from 'node:dns';
import { Agent, request } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { pause } from '../net/timing.ts';
import { mayAsk } from '../snmp/allowed.ts';
import type { Place } from './address.ts';

/** What went wrong, for the caller to put into words. */
export type Why = 'refused' | 'missing' | 'unreachable' | 'certificate' | 'slow' | 'busy' | 'too-far' | 'not-unifi' | 'broken';
export class UnifiProblem extends Error {
  readonly why: Why;
  constructor(why: Why) { super(why); this.why = why; }
}
export const isWhy = (e: unknown, ...why: Why[]): boolean => e instanceof UnifiProblem && why.includes(e.why);

export type Reply = { status: number; /** Undefined when it wasn't JSON. */ body: unknown };

const MOST_BYTES = 64 * 1024 * 1024; // the biggest sites send about 50 MB of devices
const LONGEST_REST = 10;

/** Looks up a name but only connects to private addresses, so a name can't lead the key out to the internet. */
const nearby: LookupFunction = (name, options, done) => {
  lookup(name, { ...options, all: true }, (error, found) => {
    const near = error ? [] : found.filter((a) => mayAsk(a.address));
    if (!near.length) { done(error ?? Object.assign(new Error('not a private address'), { code: 'TOO_FAR' }), '', 0); return; }
    if (options.all) done(null, near); else done(null, near[0].address, near[0].family);
  });
};

const reasonFor = (code: string): Why => {
  if (code === 'TOO_FAR') return 'too-far';
  if (/CERT|SELF_SIGNED|VERIFY|ALTNAME|ISSUER/.test(code)) return 'certificate';
  if (/SSL|EPROTO/.test(code)) return 'not-unifi'; // something is there, but it doesn't speak HTTPS
  return code === 'ETIMEDOUT' ? 'slow' : 'unreachable';
};

export type ClientOptions = { apiKey: string; allowSelfSigned: boolean; /** Milliseconds for one answer, unless asked otherwise. */ timeout: number; signal?: AbortSignal };

export class Client {
  readonly #place: Place;
  readonly #o: ClientOptions;
  /** This console's own, so accepting its home-made certificate changes nothing for anything else. */
  readonly #agent: Agent;

  constructor(place: Place, options: ClientOptions) {
    this.#place = place;
    this.#o = options;
    this.#agent = new Agent({ keepAlive: true, maxSockets: 4, rejectUnauthorized: !options.allowSelfSigned, lookup: nearby });
  }

  close(): void { this.#agent.destroy(); }

  /** Rests and asks again when the console says it is busy. Never follows a redirect: the key would go with it. */
  async ask(port: number, path: string, timeout = this.#o.timeout): Promise<Reply> {
    for (let tries = 0; ; tries++) {
      const { rest, ...reply } = await this.#once(port, path, timeout);
      if (reply.status !== 429) return reply;
      if (tries === 2) throw new UnifiProblem('busy');
      await pause(Math.min(LONGEST_REST, Math.max(1, rest)) * 1000, this.#o.signal);
    }
  }

  #once(port: number, path: string, timeout: number): Promise<Reply & { rest: number }> {
    const { apiKey, signal } = this.#o;
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const tooLong = AbortSignal.timeout(timeout);
      const fail = (e: NodeJS.ErrnoException): void => reject(signal?.aborted ? signal.reason : new UnifiProblem(tooLong.aborted ? 'slow' : reasonFor(e.code ?? '')));
      const req = request({
        host: this.#place.host, port, path, method: 'GET', agent: this.#agent, signal: signal ? AbortSignal.any([signal, tooLong]) : tooLong,
        // An IP address can't be named in the TLS greeting.
        servername: isIP(this.#place.host) ? '' : this.#place.host, headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
      }, (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on('data', (part: Buffer) => {
          size += part.length;
          if (size > MOST_BYTES) { reject(new UnifiProblem('broken')); res.destroy(); } else parts.push(part);
        });
        res.on('error', fail);
        res.on('end', () => {
          let body: unknown;
          try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* a web page, or cut short */ }
          resolve({ status: res.statusCode ?? 0, body, rest: Number(res.headers['retry-after']) || 0 });
        });
      });
      req.on('error', fail);
      req.end();
    });
  }
}
