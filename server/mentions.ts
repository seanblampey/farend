// Finds out which names are mentioned in a piece of text, however they are written there.
//
// Both the names and the text can come from the network, so both can be as awkward as anybody likes. The text is gone over once,
// letter by letter, following all the names it could be in the middle of at the same time (the Aho-Corasick method).

/** The words of a text, without capitals, accents, spaces or signs. One sign can stand for as many as 18 letters. */
export const wordsIn = (text: string): string[] => text.toLowerCase().normalize('NFKD').match(/[\p{L}\p{N}]+/gu) ?? [];

/** Longer than any label anyone can read, once every sign in it has been unfolded. */
const MOST_LETTERS = 1000;
/** All the names together. Thousands of hidden things with ordinary names fit. */
const MOST_IN_NAMES = 1_000_000;

/** So far along one or more names. */
type Step = {
  /** The next letter and where it leads. Nearly every step has only one. */
  code: number; next: Step | null; others: Map<number, Step> | null;
  /** The longest other beginning of a name that the last few letters could be. */
  back: Step | null;
  /** The name that ends here, or '', and the nearest shorter one that ends here too. */
  name: string; shorter: Step | null;
};
const step = (): Step => ({ code: -1, next: null, others: null, back: null, name: '', shorter: null });
const after = (s: Step, code: number): Step | undefined => (s.code === code ? s.next! : s.others?.get(code));

function add(from: Step, code: number): Step {
  const known = after(from, code);
  if (known) return known;
  const to = step();
  if (!from.next) [from.code, from.next] = [code, to]; else (from.others ??= new Map()).set(code, to);
  return to;
}

function follow(start: Step, at: Step, code: number): Step {
  for (let s: Step | null = at; s; s = s.back) { const to = after(s, code); if (to) return to; }
  return start;
}

function join(names: Iterable<string>): Step {
  const start = step();
  for (const name of names) {
    let at = start;
    for (let i = 0; i < name.length; i++) at = add(at, name.charCodeAt(i));
    at.name = name;
  }
  const queue = [start]; // the short beginnings first, because the long ones fall back on them
  for (const s of queue) {
    const lead = (code: number, to: Step): void => {
      to.back = s.back ? follow(start, s.back, code) : start;
      to.shorter = to.back.name ? to.back : to.back.shorter;
      queue.push(to);
    };
    if (s.next) lead(s.code, s.next);
    s.others?.forEach((to, code) => lead(code, to));
  }
  return start;
}

const isDigit = (code: number): boolean => code >= 48 && code <= 57;

export type Mentions = {
  /** Every one of the names that is in the text. */
  all: (text: string) => Set<string>;
  /** Whether any of them is. Also true when that would take too long to find out. */
  any: (text: string) => boolean;
};

/**
 * A name starts where a word does, and only a long one may stop halfway: 'safe-room-cam' is in 'Safe room camera', but 'bar'
 * isn't in 'Barrel room', nor 'till-1' in 'Till 12'. The names have to be in the plain letters that `wordsIn` gives.
 */
export function mentionsOf(names: ReadonlySet<string>): Mentions {
  if (!names.size) return { all: () => new Set(), any: () => false };
  let letters = 0;
  for (const name of names) letters += name.length;
  if (letters > MOST_IN_NAMES) return { all: () => new Set(), any: () => true };
  const start = join(names);

  /** Goes through the text until `found` says that is enough. False when there was more of it than we look at. */
  const read = (text: string, found: (name: string) => boolean): boolean => {
    const starts = new Set<number>();
    let [at, place] = [start, 0];
    for (const word of wordsIn(text)) {
      starts.add(place);
      for (let i = 0; i < word.length; i++) {
        if (++place > MOST_LETTERS) return false;
        at = follow(start, at, word.charCodeAt(i));
        const isHalfway = i + 1 < word.length;
        const isInNumber = isHalfway && isDigit(word.charCodeAt(i)) && isDigit(word.charCodeAt(i + 1));
        for (let hit = at.name ? at : at.shorter; hit; hit = hit.shorter) {
          const { name } = hit;
          if (starts.has(place - name.length) && !(isHalfway && (name.length < 6 || isInNumber)) && found(name)) return true;
        }
      }
    }
    return true;
  };
  return {
    all: (text) => { const out = new Set<string>(); read(text, (name) => { out.add(name); return false; }); return out; },
    any: (text) => { let is = false; const isWhole = read(text, () => (is = true)); return is || !isWhole; },
  };
}
