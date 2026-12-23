// Makes passwords that are easy to read out and hard to guess: a few ordinary words picked at random.
import { WORDS } from './words-list.ts';

/** Five words from a list this long give about 53 bits of choice. */
const HOW_MANY = 5;

type Source = Pick<Crypto, 'getRandomValues'>;

/** A whole number below `end`, every one equally likely. Numbers past the last full lap are thrown away, or the early words would come up more often. */
export function pickBelow(end: number, source: Source = crypto): number {
  const laps = 2 ** 32 - (2 ** 32 % end);
  const box = new Uint32Array(1);
  do source.getRandomValues(box); while (box[0] >= laps);
  return box[0] % end;
}

/** 'maple-river-lantern-otter-comet' */
export const makePassphrase = (source: Source = crypto): string => Array.from({ length: HOW_MANY }, () => WORDS[pickBelow(WORDS.length, source)]).join('-');

export const bitsOfChoice = (): number => HOW_MANY * Math.log2(WORDS.length);
