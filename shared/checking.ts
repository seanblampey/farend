// Checks something that was filled in or sent against its shape, and says what is wrong in plain words. The server and the
// sample site both use this, so the same mistake reads the same in either.
import type { z } from 'zod';

/** What people call each box they fill in. */
const BOXES: Record<string, string> = {
  name: 'The name', email: 'The email address', password: 'The password', next: 'The new password', current: 'The current password',
  code: 'The code', address: 'The address', notes: 'The note', note: 'The note', flag: 'The reason it is flagged', label: 'The label', caption: 'The caption', vlan: 'The VLAN',
  ip: 'The IP address', mac: 'The hardware address (MAC)', hostname: 'The network name', serial: 'The serial number', firmware: 'The firmware version',
  asset: 'The asset tag', link: 'The web address', publicUrl: 'The web address', text: 'The name of that end', spot: 'The place', model: 'The model',
  maker: 'The maker', color: 'The colour', meters: 'The length', watts: 'The power', speed: 'The speed', units: 'The height', u: 'The rack unit', every: 'The time between looks',
  targets: 'That network', community: 'The community', user: 'The user name', apiKey: 'The API key', q: 'The search',
};
const boxName = (path: PropertyKey[] | undefined): string => {
  const last = path?.findLast((x) => typeof x === 'string') as string | undefined;
  return last ? (Object.hasOwn(BOXES, last) ? BOXES[last]! : `“${last}”`) : 'That';
};
const number = (n: number | bigint): string => n.toLocaleString('en-AU');
const UNUSABLE = 'isn’t something Farend can use';
const isBlank = (x: unknown): boolean => typeof x !== 'string' || x.trim() === '';

type RawIssue = Parameters<z.core.$ZodErrorMap>[0];

/** Words for the mistakes that a shape in schema.ts has no words of its own for. */
function plainIssue(issue: RawIssue): string {
  const what = boxName(issue.path);
  switch (issue.code) {
    case 'invalid_type': return issue.input === undefined ? `${what} is missing` : `${what} ${UNUSABLE}`;
    case 'too_big':
      if (issue.origin === 'string') return `${what} is too long. The most is ${number(issue.maximum)} characters`;
      if (issue.origin === 'array') return `${what} has too many entries. The most is ${number(issue.maximum)}`;
      return `${what} has to be ${number(issue.maximum)} or less`;
    case 'too_small':
      if (issue.origin === 'string' && !isBlank(issue.input)) return `${what} is too short. It needs at least ${number(issue.minimum)} characters`;
      if (issue.origin === 'string' || issue.origin === 'array') return `${what} is missing`;
      return `${what} has to be ${number(issue.minimum)} or more`;
    case 'invalid_value': return `${what} isn’t one of the choices`;
    case 'invalid_format': return `${what} isn’t written the right way`;
    case 'unrecognized_keys': return `Farend doesn’t know what “${issue.keys[0]}” means here`;
    case 'invalid_union': {
      // Each shape it could have been has its own complaint. The last one is the real shape; the first is usually 'left empty'.
      const closest = issue.errors.at(-1)?.[0]?.message;
      return closest ? closest.replace(/^That(?= )/, what) : `${what} ${UNUSABLE}`;
    }
    default: return `${what} ${UNUSABLE}`;
  }
}

export type Checked<T> = { ok: true; value: T } | { ok: false; /** A whole sentence. */ message: string; /** Which change in a list is the wrong one. */ index: number | undefined };

/** Returns it tidied, or the first thing wrong with it. */
export function checkShape<T>(shape: z.ZodType<T>, value: unknown): Checked<T> {
  const read = shape.safeParse(value, { error: plainIssue });
  if (read.success) return { ok: true, value: read.data };
  const [{ message, path }] = read.error.issues;
  const at = path[0] === 'ops' ? path[1] : path[0];
  return { ok: false, message: /[.!?]$/.test(message) ? message : `${message}.`, index: typeof at === 'number' ? at : undefined };
}
