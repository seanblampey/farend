// Hands out the website itself, and the on-site helper as a single file.
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { special } from '../shared/routes.ts';
import { notFound, toProblem } from './problems.ts';
import { inlineScripts } from './security.ts';

export const isBuilt = (webRoot: string): boolean => existsSync(join(webRoot, 'index.html'));
export const scriptsIn = (webRoot: string): string[] => (isBuilt(webRoot) ? inlineScripts(readFileSync(join(webRoot, 'index.html'), 'utf8')) : []);

const readIfThere = (file: string): Buffer | null => { try { return readFileSync(file); } catch { return null; } };

/** The build puts a fingerprint in the names of these, so a file with the same name never changes. Smaller copies end in .br or .gz. */
const NEVER_CHANGES = /[/\\]assets[/\\].+-[\w-]{8,}\.\w+(\.br|\.gz)?$/;
/** None of the website's own pages have a dot in their address. */
const looksLikeFile = (path: string): boolean => path.includes('.');

const NOT_BUILT = `<!doctype html><html lang="en-AU"><meta charset="utf-8"><title>Farend</title>
<h1>Farend is running, but its website hasn’t been built yet</h1>
<p>In the Farend folder, run <code>npm run build</code>, then start Farend again.</p></html>`;

export async function addWebsite(app: FastifyInstance, o: { webRoot: string; probeFile: string }): Promise<void> {
  const built = isBuilt(o.webRoot);
  if (built) {
    await app.register(fastifyStatic, {
      root: o.webRoot, wildcard: false, index: false, preCompressed: true, cacheControl: false,
      setHeaders: (res, path) => { res.header('cache-control', NEVER_CHANGES.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'); },
    });
  }

  // Everyone who asks is sent this one copy. It is over 2 MB, and anyone may ask as often as they like.
  const helper = readIfThere(o.probeFile);
  app.get(special.probeScript, { exposeHeadRoute: false }, (_req, reply) => {
    if (!helper) return reply.code(404).type('text/plain; charset=utf-8').send('The on-site helper hasn’t been built yet. In the Farend folder, run npm run build, then start Farend again.\n');
    return reply.type('text/javascript; charset=utf-8').header('cache-control', 'no-cache').header('content-disposition', 'attachment; filename="farend-probe.mjs"').send(helper);
  });

  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0];
    const isPage = (req.method === 'GET' || req.method === 'HEAD') && !/^\/api(\/|$)/.test(path) && !looksLikeFile(path);
    if (!isPage) return reply.code(404).header('cache-control', 'no-store').send(toProblem(notFound('There is nothing at that address.')));
    if (!built) return reply.code(503).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(NOT_BUILT);
    // The website works out which page to show, so every page starts from the same file.
    return reply.sendFile('index.html');
  });
}
