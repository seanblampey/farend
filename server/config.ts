// Settings that come from where Farend is started. They are checked before anything else happens.
import { resolve } from 'node:path';
import { isNearby, matcher } from './ip.ts';

/** Something that stops Farend from starting. The message is written for the person starting it. */
export class StartProblem extends Error {}

/** Tells whether an address belongs to a proxy we believe when it says who is really asking. `hop` 0 is whoever is connected to us. */
export type Trusts = (address: string, hop: number) => boolean;

export type Config = {
  host: string;
  port: number;
  dataDir: string;
  /** Let scans look at addresses out on the internet. */
  allowPublic: boolean;
  trustProxy: false | Trusts;
};

/** Raspberry Pis and older PCs often have a Node from years ago, which would fail in ways that explain nothing. */
export function checkNode(version = process.versions.node): void {
  const [major, minor, patch] = version.split('.').map((n) => Number.parseInt(n, 10));
  const get = 'Get a newer one from https://nodejs.org, then try again.';
  if (major < 22 || (major === 22 && minor < 18)) throw new StartProblem(`It needs Node 22.18 or newer, and this computer has ${version}. ${get}`);
  if (major === 23 || major === 25) throw new StartProblem(`This computer has Node ${version}, which no longer gets security fixes. ${get}`);
  // In these, a broken bit of JSON from anybody who can reach us damages memory while it is being read (CVE-2026-143945).
  const isOpen = (major === 26 && (minor < 15 || (minor === 15 && patch < 1))) || /^27\.0\.0-alpha\.0\.[0-3]\./.test(version);
  if (isOpen) throw new StartProblem(`This computer has Node ${version}, which has a security hole that others on the network could use to break in. Get 26.15.1 or newer from https://nodejs.org, then try again.`);
}

const YES = new Set(['1', 'true', 'yes', 'on']);
const NO = new Set(['', '0', 'false', 'no', 'off']);

export function readConfig(env: Record<string, string | undefined>, startedIn: string): Config {
  const text = (name: string): string => (env[name] ?? '').trim();
  return {
    host: readHost(text('FAREND_HOST')),
    port: readPort(text('FAREND_PORT')),
    dataDir: resolve(startedIn, text('FAREND_DATA') || 'data'),
    allowPublic: readSwitch('FAREND_ALLOW_PUBLIC', env.FAREND_ALLOW_PUBLIC ?? ''),
    trustProxy: readTrust(text('FAREND_TRUST_PROXY')),
  };
}

function readHost(value: string): string {
  if (!value) return '127.0.0.1';
  if (/^[A-Za-z0-9.:_-]+$/.test(value)) return value;
  throw new StartProblem(`FAREND_HOST should be an address such as 0.0.0.0, but it is set to “${value}”.`);
}

function readPort(value: string): number {
  if (!value) return 4870;
  const port = Number(value);
  // 0 means 'any free port', which is handy for tests.
  if (/^\d+$/.test(value) && port <= 65_535) return port;
  throw new StartProblem(`FAREND_PORT should be a number from 1 to 65535, but it is set to “${value}”.`);
}

export function readSwitch(name: string, value: string): boolean {
  const v = value.trim().toLowerCase();
  if (YES.has(v)) return true;
  if (NO.has(v)) return false;
  throw new StartProblem(`${name} should be 1 for yes or 0 for no, but it is set to “${value}”.`);
}

/** '1' believes a proxy on this computer or a private network. Naming the proxy's own address is stricter. */
function readTrust(value: string): false | Trusts {
  const v = value.toLowerCase();
  if (NO.has(v)) return false;
  if (YES.has(v)) return (address, hop) => hop === 0 && isNearby(address);
  try {
    return matcher(value.split(',').map((x) => x.trim()).filter(Boolean));
  } catch {
    throw new StartProblem(`FAREND_TRUST_PROXY should be 1, 0, or the address of your proxy such as 10.0.0.5, but it is set to “${value}”.`);
  }
}
