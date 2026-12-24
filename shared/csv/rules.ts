// The few rules that writing a sheet and reading one back have to agree on.
import type { DeviceKind } from '../schema.ts';
import { unfold } from '../words.ts';

/**
 * Cells a spreadsheet could run as a formula. An apostrophe in front makes them plain text, and comes off again on the way in.
 * Where Excel splits a .csv file at semicolons the quotes round a cell don't count, so whatever follows one of those, a tab or a new line gets one too.
 */
const SIGN = '[=+\\-@＝＋－＠]';
const RISKY = new RegExp(`^(?:[' ]*${SIGN}|'*[\\t\\r\\n])`);
const [INSIDE, GUARDED] = ['', "'"].map((mark) => new RegExp(`(?<=[;\\t\\r\\n])${mark}(?=['" ]*${SIGN})`, 'g'));
export const guard = (s: string): string => (RISKY.test(s) ? `'${s}` : s).replace(INSIDE, "'");
export const unguard = (s: string): string => (s.startsWith("'") && RISKY.test(s) ? s.slice(1) : s).replace(GUARDED, '');

let memory: Map<string, string> | null = null;
/** The same few thousand words are looked up over and over while a sheet is read. This remembers them until `work` is done. */
export function remembering<T>(work: () => T): T {
  if (memory) return work();
  memory = new Map();
  try { return work(); } finally { memory = null; }
}
/** The same name, port or place however it is typed: 'SW-01' is 'sw1' and 'SFP+ 1' is 'sfp1'. Numbers stay apart, so 1/1 is not 11. */
export function key(s: string): string {
  const known = memory?.get(s);
  if (known !== undefined) return known;
  const plain = unfold(s).toLowerCase().replace(/[\p{M}'’‘`]/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/(?<=\D) | (?=\D)/g, '').replace(/(?<!\d)0+(?=\d)/g, '');
  memory?.set(s, plain);
  return plain;
}

/** The same for the name of a device, a room or a rack, which can also be nothing but signs, such as '?'. */
export const nameKey = (s: string): string => key(s) || s.trim();

/** A side of a patch panel, said after its port: '17 back'. */
export const PANEL_SIDE = /^(.*?)[\s,(]*\b(back|rear|front)\b\)?$/i;

/** The end whose VLAN a sheet talks about: the switch or router if there is one. */
export function vlanEnd<T extends { kind: DeviceKind | null }>(a: T, b: T): T {
  const minds = (e: T): boolean => e.kind === 'switch' || e.kind === 'firewall' || e.kind === 'router';
  return minds(a) || !minds(b) ? a : b;
}
