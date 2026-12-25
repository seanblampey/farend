// What every reply carries, and the check that a change was asked for by one of our own pages.
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { routes } from '../shared/routes.ts';
import { isLocalName } from './ip.ts';
import { Refusal } from './problems.ts';

/** Scripts written straight into the built page, by fingerprint, so only those exact ones may run. Normally there are none. */
export function inlineScripts(html: string): string[] {
  const found = html.matchAll(/<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi);
  return [...found].filter((m) => m[1].trim()).map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
}

const policy = (scripts: string[]): string => [
  "default-src 'self'",
  ["script-src 'self'", ...scripts].join(' '),
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

const SAFE = new Set(['GET', 'HEAD']);

/** Only names every Chromium knows: it complains on each page about any other. */
const NOT_NEEDED = ['accelerometer', 'camera', 'display-capture', 'geolocation', 'gyroscope', 'hid', 'magnetometer', 'microphone', 'midi', 'payment', 'serial', 'usb'];

export const safeHeaders = (scripts: string[]): Record<string, string> => ({
  'content-security-policy': policy(scripts),
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': NOT_NEEDED.map((x) => `${x}=()`).join(', '),
  'cross-origin-resource-policy': 'same-origin',
});

export function addSecurity(app: FastifyInstance, headers: Record<string, string>): void {
  app.addHook('onRequest', async (req, reply) => {
    reply.headers(headers);
    const isHttps = req.protocol === 'https';
    // Anywhere else browsers ignore this one, and log an error about it on every page.
    if (isHttps || isLocalName(req.headers.host ?? '')) reply.header('cross-origin-opener-policy', 'same-origin');
    // Browsers remember this for half a year and for every port of the name, so it is only said when we know they got here over HTTPS,
    // and not at a name with a port. Other things often share those, and a browser would never again open one that only speaks HTTP.
    if (isHttps && (req.port === null || req.port === 443)) reply.header('strict-transport-security', 'max-age=15552000');
    if (!SAFE.has(req.method) && req.routeOptions.url !== routes.probeReport.path) checkFromOurPage(req);
  });
}

/** Another website open in the same browser can send us a form, but it can't add this header or fake where it came from. */
function checkFromOurPage(req: FastifyRequest): void {
  const { origin } = req.headers;
  if (req.headers['x-farend'] === '1' && (origin === undefined || isSameHost(origin, req.host))) return;
  throw new Refusal(403, 'not-from-here', 'That request didn’t come from a Farend page, so it was ignored. Reload the page and try again.');
}

function isSameHost(origin: string, host: string): boolean {
  try {
    const from = new URL(origin);
    // Going through URL drops a port that only repeats the usual one, such as ':443' over HTTPS.
    return from.host !== '' && from.host === new URL(`${from.protocol}//${host}`).host;
  } catch {
    return false; // 'null' and other oddities
  }
}
