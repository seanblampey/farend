// Asks the network's own name servers who each address belongs to.
import { Resolver } from 'node:dns/promises';
import type { System } from '../net/system.ts';
import { eachLimit } from '../net/timing.ts';
import { type Clue, clue } from './clues.ts';
import { reverseName } from './records.ts';

const TIMEOUT = 1500;
const AT_ONCE = 16;
/** A server that has ignored this many questions in a row, and never answered one, is not going to. */
const PATIENCE = 6;
/** A server that gives the same name to more devices than this is making it up. */
const SHARED_BY = 3;

export type DnsOptions = { system: Pick<System, 'resolversFor' | 'port' | 'patience'>; ips: string[]; gateways: string[]; signal?: AbortSignal; onDone?: () => void };

export async function reverseLookups(o: DnsOptions): Promise<Clue[]> {
  const { system, ips, signal } = o;
  // The router usually knows its own devices best, even on computers set to use some other name server.
  const router = o.gateways.flatMap((g) => { const port = system.port(g, 53, 'udp'); return port ? [port === 53 ? g : `${g}:${port}`] : []; });
  const servers = [...new Set([...router, ...ips.flatMap((ip) => system.resolversFor(ip))])].slice(0, 6);
  const asked = servers.map((server) => {
    const resolver = new Resolver({ timeout: Math.max(100, TIMEOUT * system.patience), tries: 1 });
    try { resolver.setServers([server]); } catch { return null; }
    return { server, resolver, ignored: 0, answered: false };
  }).filter((s) => s != null);
  const stop = (): void => { for (const s of asked) s.resolver.cancel(); };
  signal?.addEventListener('abort', stop, { once: true });

  const names = new Map<string, string>();
  try {
    await eachLimit(ips, AT_ONCE, signal, async (ip) => {
      const wanted = new Set([...router, ...system.resolversFor(ip)]);
      for (const s of asked) {
        if (names.has(ip) || signal?.aborted || !wanted.has(s.server) || (s.ignored >= PATIENCE && !s.answered)) continue;
        try {
          const [name] = await s.resolver.resolvePtr(reverseName(ip));
          s.answered = true;
          if (name) names.set(ip, name);
        } catch (e) {
          // 'No such name' is an answer. Silence is not.
          if (/TIMEOUT|REFUSED|CANCELLED/.test((e as NodeJS.ErrnoException).code ?? '')) s.ignored++; else s.answered = true;
        }
      }
      o.onDone?.();
    });
  } finally { signal?.removeEventListener('abort', stop); }

  const uses = Map.groupBy(names.values(), (name) => name.toLowerCase());
  return [...names].filter(([, name]) => uses.get(name.toLowerCase())!.length <= SHARED_BY).map(([ip, name]) => clue(ip, 'dns', { name: name.replace(/\.$/, '') }));
}
