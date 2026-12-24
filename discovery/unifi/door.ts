// Finds where UniFi Network answers on a console, and which half of its API the key opens.
import type { Place } from './address.ts';
import { type Client, type Reply, UnifiProblem, type Why } from './client.ts';
import type { Get } from './official.ts';
import { Envelope, Info } from './shapes.ts';

export type Door = {
  get: Get;
  /** Older consoles only have the older half. */
  official: boolean;
  /** Where the console was and what its home-made certificate showed, to know it by next time: '443 5f1c…'. '' when others vouch for its certificate. */
  certificate: string;
};

/** UniFi consoles, UniFi OS on a computer of your own, and UniFi Network on its own. */
const USUAL = [[443, '/proxy/network'], [11_443, '/proxy/network'], [8443, '']] as const;
/** When each door had a different problem, the first of these is the one worth telling people about. */
const WORTH_SAYING: Why[] = ['changed', 'certificate', 'busy', 'not-unifi', 'slow', 'unreachable'];

export async function findDoor(client: Client, { port }: Place, patience: number): Promise<Door> {
  const problems = new Map<number, Why>();
  for (const [at, base] of port ? [[port, '/proxy/network'], [port, '']] as const : USUAL) {
    if (problems.has(at) && problems.get(at) !== 'not-unifi') continue;
    try {
      const official = await opens(client, at, base, patience);
      const print = client.printAt(at);
      if (official !== null) return { official, get: reader(client, at, base), certificate: print && `${at} ${print}` };
      problems.set(at, 'not-unifi');
    } catch (e) {
      if (!(e instanceof UnifiProblem) || !WORTH_SAYING.includes(e.why)) throw e; // a refused key isn't tried on the other doors
      problems.set(at, e.why);
    }
  }
  const said = new Set(problems.values());
  throw new UnifiProblem(WORTH_SAYING.find((why) => said.has(why)) ?? 'unreachable');
}

/** True when the official half is there, false when only the older one is, null when it isn't UniFi at all. */
async function opens(client: Client, port: number, base: string, patience: number): Promise<boolean | null> {
  const info = await client.ask(port, `${base}/integration/v1/info`, patience);
  checkKey(info);
  if (info.status === 200 && Info.safeParse(info.body).success) return true;
  const sites = await client.ask(port, `${base}/api/self/sites`, patience);
  checkKey(sites);
  const list = Envelope.safeParse(sites.body);
  if (sites.status === 200 && list.success && list.data.meta.rc === 'ok') return false;
  if (info.status >= 500 || sites.status >= 500) throw new UnifiProblem('busy'); // UniFi Network takes a few minutes to start
  return null;
}

/** Only an answer in JSON counts. A web page that wants a password could be anything. */
function checkKey({ status, body }: Reply): void {
  if ((status === 401 || status === 403) && body && typeof body === 'object') throw new UnifiProblem('refused');
}

const reader = (client: Client, port: number, base: string): Get => async (path) => {
  const { status, body } = await client.ask(port, base + path);
  if (status === 401 || status === 403) throw new UnifiProblem('refused');
  if (status === 404) throw new UnifiProblem('missing');
  if (status !== 200 || body === undefined) throw new UnifiProblem('broken');
  return body;
};
