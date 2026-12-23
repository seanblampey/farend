// Turns what people really paste into the two things a UniFi console needs: its bare address, and the key on its own.
import { bare, QUOTES, tidyAddress, UNSEEN, type Tidied } from './address.ts';

const LIKE = 'such as 192.168.1.1';
const isKeyLike = (text: string): boolean => /^[\w-]{24,}$/.test(text) && /\d/.test(text) && /[a-z]/i.test(text);

/** 'https://192.168.1.1/network/default/dashboard' to '192.168.1.1'. */
export function tidyConsole(typed: string): Tidied {
  const text = bare(typed);
  if (isKeyLike(text)) return { value: text, problem: `That looks like the key, which goes further down. This box is for the console’s address, ${LIKE}.` };
  const at = tidyAddress(typed, { like: LIKE, empty: `Type the console’s address, ${LIKE}.`, odd: `That doesn’t look like an address. Use the one you open the console at, ${LIKE}.` });
  if (/(^|\.)(ui|ubnt)\.com(:\d+)?$/.test(at.value)) return { value: text, problem: `That’s Ubiquiti’s website. Farend talks to the console itself, so use the address it has on your own network, ${LIKE}.` };
  return at;
}

/** Takes off the spaces, quotes and 'X-API-KEY:' that come along with a key. `warning` is worth a second look but may be fine. */
export function tidyKey(typed: string): Tidied & { warning: string } {
  const value = typed.replace(UNSEEN, '').replace(/\s+/g, '').replace(QUOTES, '').replace(/^(x-)?api[-_]?key[:=]/i, '').replace(QUOTES, '');
  const no = (problem: string): Tidied & { warning: string } => ({ value, problem, warning: '' });
  if (!value) return no('Paste the key the console gave you.');
  // The console's own list shows keys this way, and that is often the one people copy.
  if (/[•●∙·*]{3,}|…|\.{3}/.test(value)) return no('Most of that key is hidden. The console only shows a whole key once, when it is made, so make a new one and copy it before you leave the page.');
  if (/^https?:\/\//i.test(value) || /^\d+(\.\d+){3}(:\d+)?$/.test(value)) return no('That looks like an address. The key is the long run of letters and numbers.');
  if (/[^\x21-\x7e]/.test(value)) return no('That has characters in it that a key never has. Copy the key from the console again.');
  if (value.length < 8) return no('That’s too short to be a key. Copy all of it.');
  if (value.length > 400) return no('That’s too long to be a key. Copy the key and nothing else.');
  return { value, problem: '', warning: value.length < 24 ? 'Keys are usually longer than that. Check that all of it was copied.' : '' };
}

/** Gives a new login a name nobody has used yet: 'UniFi console', then 'UniFi console 2'. */
export function freshName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.trim().toLowerCase()));
  for (let n = 1; ; n++) {
    const next = n === 1 ? name : `${name} ${n}`;
    if (!used.has(next.toLowerCase())) return next;
  }
}
