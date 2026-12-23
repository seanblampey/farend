// What to call a lead, reading what people type for a length or a power figure, and working out what they changed.
import { endKey } from '../../../../shared/lookup.ts';
import type { Cable, CableEnd, CableKind, CablePatch } from '../../../../shared/schema.ts';
import { CABLE_KINDS, jacketName, speedText } from '../../../../shared/words.ts';

const needsNoun = (k: CableKind): boolean => k === 'power' || k === 'phone' || k === 'console' || k === 'dac';
/** A type of lead in the middle of a sentence: 'Cat 6', 'fibre, multi-mode', 'power lead'. */
const typeWords = (k: CableKind): string => (k === 'other' ? 'lead' : k.startsWith('cat') ? CABLE_KINDS[k] : `${CABLE_KINDS[k].toLowerCase()}${needsNoun(k) ? ' lead' : ''}`);
/** 'Cat 6', or 'a power lead'. */
export const aLead = (k: CableKind): string => `${needsNoun(k) || k === 'other' ? 'a ' : ''}${typeWords(k)}`;
/** 'Blue Cat 6', 'Black power lead'. */
export const leadWords = (k: CableKind, color: string): string => `${jacketName(color)} ${typeWords(k)}`;

/** `value` is null when nothing was typed. `error` says what to type instead. */
export type Read = { value: number | null; error: string };

const number = (s: string): number => (/^(\d+([.,]\d+)?|[.,]\d+)$/.test(s) ? Number(s.replace(',', '.')) : NaN);
const round = (n: number): number => Math.round(n * 100) / 100;

/** '2', '2.5 m', '0,5' and '50 cm' all work, and so does '6 ft', because that is what some leads have printed on them. */
export function readMeters(text: string): Read {
  const s = text.trim().toLowerCase();
  if (!s) return { value: null, error: '' };
  const [, n, unit] = /^([\d.,]+)\s*(m|metres?|meters?|cm|mm|ft|feet|foot|')?$/.exec(s) ?? [];
  const scale = unit === 'cm' ? 0.01 : unit === 'mm' ? 0.001 : unit && /^(f|')/.test(unit) ? 0.3048 : 1;
  const value = round(number(n ?? '') * scale);
  if (Number.isNaN(value)) return { value: null, error: 'Type the length in metres, such as 2 or 0.5.' };
  return value > 100_000 ? { value: null, error: 'That is longer than Farend can keep. Type the length in metres.' } : { value, error: '' };
}

/** '15.4' or '15.4 W'. */
export function readWatts(text: string): Read {
  const s = text.trim().toLowerCase();
  if (!s) return { value: null, error: '' };
  const value = round(number(s.replace(/\s*(w|watts?)$/, '')));
  if (Number.isNaN(value)) return { value: null, error: 'Type the power in watts, such as 15.4.' };
  return value > 2000 ? { value: null, error: 'That is more than one cable can carry. 2,000 W is the most.' } : { value, error: '' };
}

const SPEEDS = [10, 100, 1000, 2500, 5000, 10_000, 25_000, 40_000, 100_000];
/** The speeds to choose from, with an unusual one from an import kept in the list. */
export function speedChoices(now: number | null): { value: number; label: string }[] {
  const all = now === null || SPEEDS.includes(now) ? SPEEDS : [...SPEEDS, now].sort((a, b) => a - b);
  return all.map((value) => ({ value, label: speedText(value) }));
}

const nameOf = (e: CableEnd): string => (e.type === 'port' ? endKey(e.deviceId, e.portId, e.side) : `${e.type}: ${e.text}`);
const sameEnd = (x: CableEnd, y: CableEnd): boolean => nameOf(x) === nameOf(y);

/** Only what is different, so two people changing different things about one cable don't undo each other. */
export function changes(before: Cable, { a = before.a, b = before.b, ...rest }: CablePatch): CablePatch {
  const patch: CablePatch = Object.fromEntries(Object.entries(rest).filter(([k, v]) => v !== undefined && v !== before[k as keyof Cable]));
  if (!sameEnd(a, before.a)) patch.a = a;
  if (!sameEnd(b, before.b)) patch.b = b;
  return patch;
}
