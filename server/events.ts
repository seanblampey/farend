// Live updates: one long-lived reply per open page, with a line written to it each time something happens on that site.
import type { ServerResponse } from 'node:http';
import type { FastifyReply } from 'fastify';
import type { SiteEvent } from '../shared/schema.ts';
import { Refusal } from './problems.ts';

type Stream = { siteId: string; userId: string; session: string; out: ServerResponse };

const PER_PERSON = 24;
/** A page this far behind has stalled. It is cut off, and fetches everything again when it comes back. */
const MOST_UNSENT = 32 * 1024 * 1024;
/** How long the latest news is kept for pages that are just opening. */
const RECENT = 60_000;
/** Enough to bring a page up to date: everything the network says, then the newest change to the record. */
const KEPT = ['live', 'ops'] as const;

export type Events = ReturnType<typeof createEvents>;

export function createEvents({ isAlive, now, beatMs = 20_000 }: { isAlive: (session: string) => boolean; now: () => number; beatMs?: number }) {
  const streams = new Set<Stream>();
  const latest = { live: new Map<string, { at: number; line: string }>(), ops: new Map<string, { at: number; line: string }>() };

  const cut = (s: Stream): void => { streams.delete(s); s.out.destroy(); };
  const write = (s: Stream, text: string): void => {
    if (s.out.writableLength > MOST_UNSENT) cut(s);
    else s.out.write(text);
  };
  const lineFor = (event: SiteEvent): string => `data: ${JSON.stringify(event)}\n\n`;

  // A quiet connection gets dropped by routers and proxies, and a sign-out has to reach pages that are only listening.
  const beat = setInterval(() => {
    for (const s of streams) if (isAlive(s.session)) write(s, ': still here\n\n'); else cut(s);
    for (const kind of KEPT) for (const [id, e] of latest[kind]) if (e.at < now() - RECENT) latest[kind].delete(id);
  }, beatMs);
  beat.unref();

  return {
    /** Turns a reply into a stream of live updates. `first` is sent straight away. */
    open(reply: FastifyReply, who: { siteId: string; userId: string; session: string }, first: SiteEvent[]): void {
      if ([...streams].filter((s) => s.userId === who.userId).length >= PER_PERSON) {
        throw new Refusal(429, 'too-many-pages', 'You have Farend open in too many places at once. Close some of them, then reload this page.');
      }
      reply.hijack();
      const out = reply.raw;
      const stream: Stream = { ...who, out };
      out.writeHead(200, { ...reply.getHeaders() as Record<string, string>, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
      out.on('close', () => streams.delete(stream));
      out.on('error', () => cut(stream));
      out.write('retry: 3000\n\n');
      // Something may have happened between this page loading the site and starting to listen. Hearing it twice does no harm.
      for (const kind of KEPT) {
        const last = latest[kind].get(who.siteId);
        if (last && last.at >= now() - RECENT) out.write(last.line);
      }
      for (const e of first) out.write(lineFor(e));
      streams.add(stream);
    },

    /** Tells every open page of a site. */
    send(siteId: string, event: SiteEvent): void {
      const line = lineFor(event);
      if (event.type === 'ops' || event.type === 'live') latest[event.type].set(siteId, { at: now(), line });
      for (const s of streams) if (s.siteId === siteId) write(s, line);
    },

    /** Tells every open page of one person that something about their account has changed. */
    tellPerson(userId: string): void { for (const s of streams) if (s.userId === userId) write(s, lineFor({ type: 'you' })); },

    cutSessions(hashes: string[]): void { for (const s of streams) if (hashes.includes(s.session)) cut(s); },
    cutSite(siteId: string): void { for (const kind of KEPT) latest[kind].delete(siteId); for (const s of streams) if (s.siteId === siteId) cut(s); },
    /** How many pages are listening. */
    count: (): number => streams.size,
    close(): void { clearInterval(beat); for (const s of streams) cut(s); },
  };
}
