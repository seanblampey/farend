// Finds out who is on our own networks, whether or not they care to answer. To deliver a stray datagram the operating system
// has to ask "who has this address?" for us, and every device must answer that to use the network at all.
import type { Speed } from './sweep.ts';
import type { System } from './system.ts';
import { pacer } from './timing.ts';
import { openMailbox } from './udp.ts';

const DEAD_PORT = 9; // 'discard': by definition nobody minds what arrives there
/** Linux keeps each datagram until its address answers or 3 s have passed, and one socket can only hold about 200. */
const SOCKETS = 8;
/**
 * Nudges a second. Every silent address sits in the computer's table of neighbours for a few seconds. Linux has room for about
 * 1,000 and Windows for 256, shared with everything else the computer is doing, so go slowly enough never to fill it.
 */
const PACE = { gentle: 60, normal: process.platform === 'win32' ? 80 : 200 };
/** There is only one such table, so scans going on at the same time take turns. */
const together = pacer(PACE.normal);

export type Nudger = { nudge(ip: string): Promise<void>; close(): Promise<void> };

/** null when this computer won't let us send anything. */
export async function openNudger(system: Pick<System, 'port' | 'home'>, speed: Speed, signal?: AbortSignal): Promise<Nudger | null> {
  const boxes = (await Promise.all(Array.from({ length: SOCKETS }, () => openMailbox(system, {})))).filter((b) => b != null);
  if (!boxes.length) return null;
  const turn = pacer(PACE[speed]);
  let next = 0;
  return {
    async nudge(ip) {
      await turn(signal);
      await together(signal);
      await boxes[next++ % boxes.length].send(Buffer.alloc(0), ip, DEAD_PORT);
    },
    close: async () => { await Promise.all(boxes.map((b) => b.close())); },
  };
}
