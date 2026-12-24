// Everything to do with looking at the network: scans, watching, what to ignore, and saved logins.
import { isIP } from 'node:net';
import type { Tested } from '../discovery/unifi/index.ts';
import type { NewCredential, SiteLive } from '../shared/schema.ts';
import type { Credentials } from './credentials.ts';
import type { Handlers } from './http.ts';
import { isPublicAddress } from './ip.ts';
import type { LiveStore } from './live.ts';
import { badRequest, notFound } from './problems.ts';
import { hideSecrets, secretsIn } from './safe.ts';
import type { Scanner, Scans } from './scans.ts';
import type { SiteStore } from './sites.ts';

type Names = 'networks' | 'startScan' | 'stopScan' | 'hideHost' | 'forgetHost' | 'dismiss' | 'setWatch' | 'credentials' | 'addCredential' | 'removeCredential' | 'testCredential';
const MOST_DISMISSED = 5000;
const LONGEST_TRY = 30_000; // ms

const withOrWithout = (list: string[], item: string, wanted: boolean): string[] => {
  const rest = list.filter((x) => x !== item);
  return wanted ? [...rest, item] : rest;
};

export function networkHandlers(o: {
  sites: SiteStore; live: LiveStore; scans: Scans; credentials: Credentials; scanner: Scanner; allowPublic: boolean; log: (line: string) => void;
}): Pick<Handlers, Names> {
  const { sites, live, scans, credentials, scanner, log } = o;
  const change = (siteId: string, fn: (l: SiteLive) => SiteLive): { ok: true } => { live.update(siteId, fn); return { ok: true }; };
  const mustKnow = (l: SiteLive, key: string): void => {
    if (!l.hosts.some((h) => h.key === key)) throw notFound('That device isn’t in the list any more.');
  };

  return {
    networks: () => scanner.listNetworks(),
    startScan: ({ params, body }) => {
      sites.get(params.id);
      return scans.start(params.id, body);
    },
    stopScan: async ({ params }) => {
      sites.get(params.id);
      await scans.stop(params.id);
      return { ok: true };
    },

    hideHost: ({ params, body }) => change(params.id, (l) => {
      if (body.hidden) mustKnow(l, params.key);
      return { ...l, hidden: withOrWithout(l.hidden, params.key, body.hidden) };
    }),
    forgetHost: ({ params: { id, key } }) => change(id, (l) => {
      mustKnow(l, key);
      return {
        ...l, hosts: l.hosts.filter((h) => h.key !== key), hidden: withOrWithout(l.hidden, key, false),
        switches: l.switches.filter((v) => v.hostKey !== key), links: l.links.filter((x) => x.hostKey !== key && x.switchKey !== key),
      };
    }),
    dismiss: ({ params, body }) => change(params.id, (l) => ({ ...l, dismissed: withOrWithout(l.dismissed, body.id, body.dismissed).slice(-MOST_DISMISSED) })),
    setWatch: ({ params, body }) => change(params.id, (l) => {
      const request = body.request ?? l.watch.request;
      if (body.on && !request) throw badRequest('Scan this network once first, so Farend knows where to look.');
      return { ...l, watch: { ...body, request: request && { ...request, credentialIds: credentials.known(params.id, request.credentialIds) } } };
    }),

    credentials: () => credentials.list(),
    addCredential: ({ body }) => {
      if (body.siteId) sites.get(body.siteId);
      return credentials.add(body);
    },
    removeCredential: ({ params }) => {
      live.dropLogin(params.id, () => credentials.remove(params.id));
      return { ok: true };
    },
    testCredential: async ({ params, body }) => {
      const login = credentials.toTry(params.id, body.afresh);
      const address = (login.type === 'unifi' ? login.address : body.address).trim();
      if (!address) throw badRequest('Type the address of a switch to try this login on.');
      if (!o.allowPublic && isPublicAddress(hostIn(address))) throw badRequest('That address is out on the internet. Farend only talks to private networks unless it is started with FAREND_ALLOW_PUBLIC=1.');
      return tryLogin(scanner, login, address, log);
    },
  };
}

/** The name or number in whatever someone typed: '10.0.0.5:161', '[fd00::9]', 'https://unifi.local/login'. URL reads odd numbers such as 0x0a000005 the way a connection would. */
function hostIn(address: string): string {
  const rest = address.replace(/^[a-z][a-z\d+.-]*:\/\//i, '');
  return URL.parse(`http://${isIP(rest) === 6 ? `[${rest}]` : rest}`)?.hostname.replace(/^\[|\]$/g, '') ?? address;
}

async function tryLogin(scanner: Scanner, login: NewCredential, address: string, log: (line: string) => void): Promise<Tested> {
  const secrets = secretsIn(login);
  const [control, tooSlow] = [new AbortController(), Promise.withResolvers<Tested>()];
  const timer = setTimeout(() => {
    tooSlow.resolve({ ok: false, message: 'Nothing answered in time. Check the address, and that this login is turned on there.' });
    control.abort();
  }, LONGEST_TRY).unref();
  try {
    const { message, ...rest } = await Promise.race([scanner.testCredential(login, address, control.signal), tooSlow.promise]);
    return { ...rest, message: hideSecrets(message, secrets) };
  } catch (e) {
    log(`Trying a saved login failed: ${hideSecrets(e instanceof Error ? e.stack ?? e.message : String(e), secrets)}`);
    return { ok: false, message: 'Something went wrong while trying that login. Check the address, then try again.' };
  } finally { clearTimeout(timer); }
}
