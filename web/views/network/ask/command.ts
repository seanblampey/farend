// The one line that fetches the on-site helper and starts it, and the address to put in that line.
import { special } from '../../../../shared/routes.ts';
import type { Tidied } from './address.ts';

export type System = 'unix' | 'windows';
const FILE = 'farend-probe.mjs';
/** Where Farend is unless someone moved it. */
const USUAL = 'http://localhost:4870';

/** Is this an address nobody but the computer itself can use? */
export function isOnlyHere(address: string): boolean {
  try {
    const { hostname } = new URL(address);
    return hostname === 'localhost' || hostname.endsWith('.localhost') || /^(127\.|0\.0\.0\.0$)/.test(hostname) || hostname === '[::1]' || hostname === '[::]';
  } catch { return false; }
}

/** The best address to give another computer: the one an admin set, else how we got here, else one this computer says it has. */
export function farendAddress({ publicUrl, origin, addresses }: { publicUrl: string; origin: string; addresses: string[] }): string {
  if (publicUrl) return publicUrl.replace(/\/+$/, '');
  const here = /^https?:\/\//.test(origin) ? origin : USUAL; // the sample can be opened from a file, which has no address
  if (!isOnlyHere(here)) return here;
  return addresses.find((a) => !isOnlyHere(a)) ?? here;
}

/** Takes 'nas.local:4870' or any page copied from Farend's address bar, and leaves the part the helper needs. */
export function tidyFarend(typed: string): Tidied {
  const text = typed.trim();
  if (!text) return { value: '', problem: 'Type the address people open this Farend at.' };
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(text) ? text : `http://${text}`);
    if (!/^https?:$/.test(u.protocol) || u.username || /\s/.test(text)) throw new Error('not a plain web address');
    return { value: u.origin + u.pathname.replace(/\/(sites|equipment|settings|demo|welcome|setup|sign-in|s)(\/.*)?$/, '').replace(/\/+$/, ''), problem: '' };
  } catch {
    return { value: text, problem: 'That isn’t a web address. Use the one people open this Farend at, such as http://10.0.0.5:4870.' };
  }
}

/** `every` is in minutes; null looks once and stops. */
type Choices = { server: string; token: string; every: number | null };

/** The command in two parts, fetch it and start it, each cut where a line may break without looking like two commands. */
export function commandParts(system: System, { server, token, every }: Choices): [string[], string[]] {
  const q = (text: string): string => quote(system, text);
  const file = q(server + special.probeScript);
  const start = [`node ${FILE}`, `--server ${q(server)}`, `--token ${q(token)}`];
  const often = every === null ? '--once' : `--every ${every}`;
  if (system === 'unix') return [['curl -fsSL', file, `-o ${FILE} &&`], [...start, often]];
  // The PowerShell that comes with Windows has no '&&'.
  return [['Invoke-WebRequest', file, `-OutFile ${FILE}`, '-UseBasicParsing;'], [`if ($?) { ${start[0]}`, ...start.slice(1), `${often} }`]];
}
/** The same, as the one line to paste. */
export const commandFor = (system: System, choices: Choices): string => commandParts(system, choices).flat().join(' ');

/** Quotes only what needs it, so the command stays easy to read. */
const quote = (system: System, text: string): string => (/^[\w./:-]+$/.test(text) ? text : `'${text.replaceAll("'", system === 'unix' ? `'\\''` : "''")}'`);
