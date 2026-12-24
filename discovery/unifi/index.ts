// Asks UniFi consoles what is on the network and which port everything is plugged into. Reads only, with the key people made for it.
import { isIP } from 'node:net';
import type { Host, NewCredential } from '../../shared/schema.ts';
import { count } from '../../shared/words.ts';
import { checkStopped, eachLimit } from '../net/timing.ts';
import { TOO_FAR } from '../snmp/allowed.ts';
import type { HostHint, Told } from '../switches.ts';
import { type Place, readPlace } from './address.ts';
import { classicSites, readClassic } from './classic.ts';
import { Client, UnifiProblem, type Why } from './client.ts';
import { type Door, findDoor } from './door.ts';
import { joinSite } from './join.ts';
import { MOST, type SiteAnswer } from './model.ts';
import { officialSites, readOfficial, type Site } from './official.ts';
import { viewsOf } from './views.ts';

export type UnifiLogin = Extract<NewCredential, { type: 'unifi' }> & {
  /** The certificate the console had when this login first worked, as a `Door` tells it. '' or nothing while it hasn't yet. */
  certificate?: string;
  /** Remembers it for next time. */
  onCertificate?: (certificate: string) => void;
};
export type UnifiAnswers = { found: Told[]; hints: HostHint[]; problems: string[] };

const PACE = { normal: { finding: 5000, answer: 20_000, atOnce: 4 }, gentle: { finding: 10_000, answer: 40_000, atOnce: 2 } };
type Pace = (typeof PACE)['normal'];
/** The most things to keep what consoles say about, however many they look after. A scan report holds a fifth of it. */
const MOST_TOLD = 100_000;

export async function askUnifi(input: {
  hosts: Host[]; credentials: NewCredential[]; speed: 'gentle' | 'normal'; signal?: AbortSignal; onProgress?: (progress: number, note: string) => void;
}): Promise<UnifiAnswers> {
  const { hosts, signal } = input;
  const pace = PACE[input.speed];
  const out: UnifiAnswers = { found: [], hints: [], problems: [] };
  const logins = input.credentials.filter((c) => c.type === 'unifi');
  const room = { macs: MOST.heardInAll };
  for (const [i, login] of logins.entries()) {
    input.onProgress?.(i / logins.length, 'Asking the UniFi console');
    const place = readPlace(login.address);
    const at = 'message' in place ? login.address : place.host;
    try {
      if ('message' in place) { out.problems.push(`The address on the saved login “${login.name}” can’t be used. ${place.message}`); continue; }
      const client = open(login, place, pace.answer, signal);
      try {
        const door = await enter(client, login, place, pace.finding);
        const sites = await sitesOn(door);
        const here = await onThisNetwork(door, sites, hosts, pace, signal);
        if (sites.length === MOST.sites) out.problems.push(`The UniFi console at ${at} looks after a great many sites. Farend only looked at the first ${MOST.sites.toLocaleString('en-AU')}.`);
        if (!here.length) out.problems.push(`The UniFi console at ${at} looks after ${count(sites.length, 'site')}, and none of them match what this scan found.`);
        const missing = new Set<Why>();
        for (const site of here) {
          if (out.hints.length > MOST_TOLD) { out.problems.push(`The UniFi console at ${at} looks after more than Farend can keep track of, so some of it was left out.`); break; }
          const { answer, noPorts } = await readSite(door, site, pace, signal);
          if (noPorts) missing.add(noPorts);
          const { found, hints } = viewsOf(answer, hosts, isIP(place.host) ? place.host : '', room);
          for (const f of found) out.found.push(f);
          for (const h of hints) out.hints.push(h);
        }
        if (missing.size) out.problems.push(`The UniFi console at ${at} listed its devices, but ${missing.has('refused') ? 'this key can’t see' : 'it didn’t say'} which port each device is on. ${HELP_WITH_PORTS}`);
      } finally { client.close(); }
    } catch (e) {
      if (!(e instanceof UnifiProblem)) throw e;
      out.problems.push(inWords(e.why, at, true));
    }
  }
  checkStopped(signal);
  return out;
}

/** Where the console was the last time, and what it showed there. */
const known = ({ certificate = '' }: UnifiLogin): { port: number | null; print: string } => { const [port, print = ''] = certificate.split(' '); return { port: Number(port) || null, print }; };

function open(login: UnifiLogin, place: Place, timeout: number, signal?: AbortSignal): Client {
  if (!/^[\x21-\x7e]+$/.test(login.apiKey)) throw new UnifiProblem('refused'); // no real key has these, and they can't be sent
  return new Client(place, { apiKey: login.apiKey, allowSelfSigned: login.allowSelfSigned, print: known(login).print, timeout, signal });
}

/** Goes back to the same door once it is known. Other things on that computer have certificates of their own, and no business with the key. */
async function enter(client: Client, login: UnifiLogin, { host, port }: Place, patience: number): Promise<Door> {
  const door = await findDoor(client, { host, port: port ?? known(login).port }, patience);
  if (door.certificate && !login.certificate) login.onCertificate?.(door.certificate);
  return door;
}

async function sitesOn({ official, get }: Door): Promise<Site[]> {
  const sites = await (official ? officialSites(get) : classicSites(get));
  if (!sites.length) throw new UnifiProblem('broken');
  return sites;
}

/** A console can look after places all over the country. Only the ones with something this scan found are here. */
async function onThisNetwork({ official, get }: Door, sites: Site[], hosts: Host[], pace: Pace, signal?: AbortSignal): Promise<Site[]> {
  if (sites.length === 1) return sites;
  const macs = new Set(hosts.map((h) => h.mac).filter(Boolean));
  const here = new Set<Site>();
  await eachLimit(sites, pace.atOnce, signal, async (site) => {
    const { gear, clients } = await (official ? readOfficial(get, site.id, false, 1, signal) : readClassic(get, site.ref));
    if (gear.some((g) => g.own.some((mac) => macs.has(mac))) || clients.some((c) => macs.has(c.mac))) here.add(site);
  });
  return sites.filter((s) => here.has(s));
}

/** `noPorts` says why the older half wouldn't answer, when only the official half did. */
async function readSite({ official, get }: Door, site: Site, pace: Pace, signal?: AbortSignal, details = true): Promise<{ answer: SiteAnswer; noPorts: Why | null }> {
  const [first, second] = [official ? await attempt(readOfficial(get, site.id, details, pace.atOnce, signal)) : null, await attempt(readClassic(get, site.ref))];
  if (second.problem && !first?.answer) throw first?.problem ?? second.problem;
  return { answer: joinSite(first?.answer ?? null, second.answer), noPorts: second.problem?.why ?? null };
}

async function attempt(work: Promise<SiteAnswer>): Promise<{ answer: SiteAnswer | null; problem: UnifiProblem | null }> {
  try { return { answer: await work, problem: null }; } catch (problem) {
    if (problem instanceof UnifiProblem) return { answer: null, problem };
    throw problem;
  }
}

const OTHER_CERTIFICATE = 'has a different certificate from the one it had';
const HELP_WITH_PORTS = 'To fill that in, turn on SNMP for the switches and add an SNMP login.';

/** `scanning` when it will be read after a scan, rather than next to the login that was just typed. */
function inWords(why: Why, at: string, scanning: boolean): string {
  const again = scanning ? 'then scan again' : 'then try again';
  switch (why) {
    // A key made in Site Manager, on Ubiquiti's website, is for their cloud and is refused here. Integrations has moved from Settings to the menu over the years.
    case 'refused': return `The UniFi console at ${at} did not accept that key. Make a new one on the console itself, in the Network app under Integrations. If that isn’t in its menu, look in Settings, under Control Plane.`;
    case 'certificate': return scanning
      ? `The UniFi console at ${at} has a home-made certificate, and its saved login doesn’t allow that. Add the login again with “It has its own home-made certificate” ticked.`
      : `The console at ${at} has a home-made certificate. Tick “It has its own home-made certificate”, then try again.`;
    case 'changed': return scanning
      ? `The UniFi console at ${at} ${OTHER_CERTIFICATE} when its login was saved, so Farend didn’t send it the key. If someone has reset or replaced the console, an admin can test that login under “Switches and consoles” and accept the new certificate. If not, find out what is answering there.`
      : `The console at ${at} ${OTHER_CERTIFICATE} before, so Farend didn’t send it the key. That is normal once a console has been reset or replaced. If it hasn’t been, something else may be answering in its place.`;
    case 'not-unifi': return `Something answered at ${at}, but it isn’t a UniFi console. Check the address, ${again}.`;
    case 'slow': return `The UniFi console at ${at} took too long to answer. Wait a minute, ${again}.`;
    case 'busy': return `The UniFi console at ${at} is starting up or too busy to answer. Wait a minute, ${again}.`;
    case 'unreachable': return `Nothing answered at ${at}. Check the address, and that the console is turned on, ${again}.`;
    case 'too-far': return TOO_FAR;
    default: return `The UniFi console at ${at} sent something Farend couldn’t read. Wait a minute, ${again}.`;
  }
}

/* ------------------------------------------------------------------ trying one login */

const TEST_PATIENCE = 20_000;
const MOST_TO_COUNT = 10;

/** `changed` when the only thing wrong is that the console has another certificate now. */
export type Tested = { ok: boolean; message: string; changed?: boolean };

export async function testUnifi(login: UnifiLogin): Promise<Tested> {
  const place = readPlace(login.address);
  if ('message' in place) return { ok: false, message: place.message };
  const enough = AbortSignal.timeout(TEST_PATIENCE);
  let client: Client | undefined;
  try {
    client = open(login, place, PACE.normal.answer, enough);
    const door = await enter(client, login, place, PACE.normal.finding);
    const sites = await sitesOn(door);
    if (sites.length > MOST_TO_COUNT) return { ok: true, message: `Connected to UniFi Network, which looks after ${count(sites.length, 'site')}. Farend will use the ones that match what a scan finds.` };
    const all: SiteAnswer = { gear: [], clients: [] };
    let sees = true;
    for (const site of sites) {
      const { answer, noPorts } = await readSite(door, site, PACE.normal, enough, false);
      for (const g of answer.gear) all.gear.push(g);
      for (const c of answer.clients) all.clients.push(c);
      sees &&= !noPorts;
    }
    const gateway = all.gear.find((g) => g.kind === 'router' || g.kind === 'firewall');
    const what = sites.length > 1 ? `UniFi Network, ${count(sites.length, 'site')}` : gateway?.name || gateway?.model || 'the UniFi console';
    const ports = sees ? 'It can see which port each device is on.' : `This key can’t see which port each device is on, so Farend will only get names from it. ${HELP_WITH_PORTS}`;
    return { ok: true, message: `Connected to ${what}, ${count(all.gear.length, 'UniFi device')}, ${count(all.clients.length, 'client')}. ${ports}` };
  } catch (e) {
    if (enough.aborted) return { ok: false, message: inWords('slow', place.host, false) };
    if (e instanceof UnifiProblem) return { ok: false, message: inWords(e.why, place.host, false), ...(e.why === 'changed' && { changed: true }) };
    throw e;
  } finally { client?.close(); }
}
