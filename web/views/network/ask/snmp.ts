// What a switch wants to know before it answers over SNMP, and what is wrong with what was typed.
import type { NewCredential } from '../../../../shared/schema.ts';
import { bare, tidyAddress, type Tidied } from './address.ts';

type V3 = Extract<NewCredential, { type: 'snmp-v3' }>;
export type SnmpForm = { way: 'community' | 'v3'; name: string; community: string; user: string; auth: V3['authProtocol']; authKey: string; priv: V3['privProtocol']; privKey: string };
export type SnmpProblems = Partial<Record<'name' | 'community' | 'user' | 'authKey' | 'privKey', string>>;

/** SHA and AES-128 are what most switches offer first. */
export const NEW_SNMP: Omit<SnmpForm, 'name'> = { way: 'community', community: '', user: '', auth: 'sha', authKey: '', priv: 'aes', privKey: '' };

// The names switches use, so they can be matched by eye.
export const AUTH_WORDS: [V3['authProtocol'], string][] = [['sha', 'SHA'], ['sha256', 'SHA-256'], ['sha512', 'SHA-512'], ['md5', 'MD5'], ['none', 'None']];
export const PRIV_WORDS: [V3['privProtocol'], string][] = [['aes', 'AES-128'], ['aes256', 'AES-256'], ['des', 'DES'], ['none', 'None']];

/** Every version 3 switch insists on this many. */
const SHORTEST = 8;
const lineEnds = (s: string): string => s.replace(/[\r\n\t\u200b\ufeff]+/g, '');

/** Gives back the login to save, or what to fix first. */
export function readSnmp(f: SnmpForm): { login: NewCredential | null; problems: SnmpProblems } {
  const name = f.name.trim();
  const read = f.way === 'community' ? readCommunity(f, name) : readUser(f, name);
  const all: SnmpProblems = { name: name ? '' : 'Give it a name, so you can tell it from the others.', ...read.problems };
  const problems = Object.fromEntries(Object.entries(all).filter(([, why]) => why)) as SnmpProblems;
  return { login: Object.keys(problems).length ? null : read.login, problems };
}
type Read = { login: NewCredential; problems: SnmpProblems };

function readCommunity(f: SnmpForm, name: string): Read {
  const community = lineEnds(f.community);
  return { login: { type: 'snmp-community', name, community }, problems: { community: community.trim() ? '' : 'Type the read-only name that is set on the switch.' } };
}

function readUser(f: SnmpForm, name: string): Read {
  const user = f.user.trim();
  const signs = f.auth !== 'none';
  const scrambles = signs && f.priv !== 'none'; // a switch can't scramble answers for someone it hasn't checked
  const [authKey, privKey] = [signs ? lineEnds(f.authKey) : '', scrambles ? lineEnds(f.privKey) : ''];
  return {
    login: { type: 'snmp-v3', name, user, authProtocol: f.auth, authKey, privProtocol: scrambles ? f.priv : 'none', privKey },
    problems: { user: user ? '' : 'Type the user’s name, as it is on the switch.', authKey: signs ? passwordProblem(authKey) : '', privKey: scrambles ? passwordProblem(privKey) : '' },
  };
}

const passwordProblem = (p: string): string => (!p ? 'Type the password, as it is on the switch.' : p.length < SHORTEST ? `Passwords for version 3 have at least ${SHORTEST} characters.` : '');

/** Worth saying, but not in the way. */
export function secretNote(secret: string): string {
  const s = lineEnds(secret);
  if (s === 'public') return 'Farend already tries “public” on everything, so there’s no need to save it.';
  if (s.trim() && s !== s.trim()) return `There’s a space at the ${s === s.trimStart() ? 'end' : 'start'}. Take it out, unless the switch has it too.`;
  return '';
}

const LIKE = 'such as 10.0.0.2';
/** The address of a switch's web page will do, without the port that page uses: SNMP has its own. */
export function tidySwitch(typed: string): Tidied {
  const at = tidyAddress(typed, { like: LIKE, empty: `Type the address of a switch, ${LIKE}.`, odd: `That doesn’t look like an address. Use the switch’s own, ${LIKE}.` });
  return at.problem || !/^https?:/i.test(bare(typed)) ? at : { value: at.value.replace(/:\d+$/, ''), problem: '' };
}
