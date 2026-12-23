// Ids that come out the same every time for the same finding, so a 'no' sticks and pressing a button twice can't add a thing twice.

const ALPHABET = '23456789abcdefghjkmnpqrstvwxyz'; // the same letters as newId in ../../make.ts

/** Boils any text down to 53 bits, spread evenly (the well-known cyrb53 mixing steps). */
function mix(text: string, seed: number): number {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** 14 letters that are always the same for the same text. */
export function codeFor(text: string): string {
  let out = '';
  for (const seed of [1, 2]) for (let n = mix(text, seed), i = 0; i < 7; i++, n = Math.floor(n / ALPHABET.length)) out += ALPHABET[n % ALPHABET.length];
  return out;
}

/** An id for something a suggestion would add. The next one along if that is taken. */
export function idFor(prefix: string, what: string, taken: (id: string) => boolean): string {
  for (let n = 0; ; n++) {
    const id = `${prefix}_${codeFor(n ? `${what} ${n}` : what)}`;
    if (!taken(id)) return id;
  }
}

const LONGEST = 200; // what the data shape allows
/** Joined with ':', which no device id, port id or host key can have in it. */
export function findingId(kind: string, ...parts: string[]): string {
  const id = [kind, ...parts].join(':');
  return id.length <= LONGEST ? id : `${kind}:${codeFor(id)}`;
}
