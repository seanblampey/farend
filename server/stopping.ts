// Stopping without keeping anyone waiting. Left to itself, Node waits for every connection to end, and browsers hold on to theirs
// for a minute or more in case they want something else.
import type { FastifyInstance } from 'fastify';
import type { Socket } from 'node:net';
import { Refusal } from './problems.ts';

/** Add this after the security headers, so that what it says to people carries them too. */
export function createStopping(app: FastifyInstance, graceMs: number) {
  /** Connections nobody is being answered on: spare ones, ones kept for later, and ones with only part of a request so far. */
  const idle = new Set<Socket>();
  let isStopping = false;
  let hasHungUp = false;

  const rest = (s: Socket): void => {
    if (hasHungUp) s.destroySoon();
    else if (!s.destroyed) idle.add(s);
  };
  app.server.on('connection', (s: Socket) => { rest(s); s.on('close', () => idle.delete(s)); });
  app.server.on('request', ({ socket }, res) => { idle.delete(socket); res.on('close', () => rest(socket)); });

  app.addHook('onRequest', async (req) => {
    // 'offline' is what the website calls no answer at all, so it treats the two alike.
    if (isStopping && req.url.startsWith('/api/')) throw new Refusal(503, 'offline', 'Farend is being stopped. Try again once it is running.');
  });

  return {
    /** From here on nothing new is started. What has been asked for already is still answered. */
    begin(): void { isStopping = true; },
    /** Ends every connection: straight away when nobody is being answered on it, otherwise once they have been, or after `graceMs`. */
    hangUp(): void {
      hasHungUp = true;
      for (const s of idle) s.destroy();
      setTimeout(() => app.server.closeAllConnections(), graceMs).unref();
    },
  };
}
