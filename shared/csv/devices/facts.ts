// What a row says about a device on record, next to what the record says.
import { GENERIC } from '../../library/generic.ts';
import { findModel } from '../../library/index.ts';
import { modelWords, plainIp } from '../../live/names.ts';
import { templateOf, whereIs } from '../../lookup.ts';
import type { Device, DevicePatch, Site } from '../../schema.ts';
import { DEVICE_KINDS, STATUS_WORDS } from '../../words.ts';
import type { DeviceFact } from '../columns.ts';
import { kindNamed } from '../kinds.ts';
import { isMangled } from '../mangled.ts';
import { key } from '../rules.ts';
import { isGeneral } from './models.ts';
import type { Places } from './places.ts';
import type { Said } from './rows.ts';

export type Fact = {
  fact: DeviceFact;
  /** 'blank' when the record has nothing yet, so that there is nothing to choose. */
  is: 'same' | 'blank' | 'differs';
  was: string;
  now: string;
  /** What to change. A model and a place take more working out than this. */
  patch: DevicePatch;
};

const TEXT = ['name', 'ip', 'mac', 'hostname', 'serial', 'asset', 'firmware', 'link', 'notes'] as const;
const oneLine = (s: string): string => s.replace(/\r\n?/g, '\n');
/** The same thing said in another way. In Farend's own list only what a spreadsheet does by itself counts as that. */
function isSame(fact: (typeof TEXT)[number], was: string, now: string, ours: boolean): boolean {
  if (oneLine(was) === now || isMangled(was, now) || (fact === 'ip' && !!plainIp(was) && plainIp(was) === plainIp(now))) return true;
  if (ours || !was) return false;
  if (fact === 'notes') return oneLine(was).includes(now);
  if (fact === 'hostname') return key(was.split('.')[0]) === key(now.split('.')[0]) && (!was.includes('.') || !now.includes('.'));
  if (fact === 'firmware') return key(was.replace(/^v(er(sion)?)?[\s.]*(?=\d)/i, '')) === key(now.replace(/^v(er(sion)?)?[\s.]*(?=\d)/i, ''));
  if (fact === 'link') return was.replace(/\/$/, '').toLowerCase() === now.replace(/\/$/, '').toLowerCase();
  return key(was) === key(now);
}

/** Everything a row says about a device, against the record. What it leaves blank isn't in here. */
export function factsOf(site: Site, places: Places, d: Device, s: Said): Fact[] {
  const out: Fact[] = [];
  const add = (fact: DeviceFact, is: Fact['is'], was: string, now: string, patch: DevicePatch = {}): void => { out.push({ fact, is, was, now, patch }); };
  for (const fact of TEXT) {
    if (!s[fact] || (fact === 'name' && s.namedBy)) continue;
    add(fact, isSame(fact, d[fact], s[fact], s.ours) ? 'same' : d[fact] ? 'differs' : 'blank', d[fact], s[fact], { [fact]: s[fact] });
  }
  // 'Device' only means that nobody has said what it is.
  if (s.kind && s.kind !== 'other') add('kind', s.kind === d.kind ? 'same' : d.kind === 'other' ? 'blank' : 'differs', DEVICE_KINDS[d.kind].one, DEVICE_KINDS[s.kind].one, { kind: s.kind });

  const t = templateOf(site, d);
  const [was, now] = [modelWords(t.maker, t.model), modelWords(s.maker, s.model)];
  if (s.model) {
    const same = s.ours ? t.maker === s.maker && (t.model === s.model || isMangled(t.model, s.model)) : key(was) === key(now) || findModel(s.maker, s.model)?.id === t.id;
    // A general word such as 'Switch' or '24-port switch' never takes the place of anything.
    const isWord = !s.maker && (!!kindNamed(s.model) || GENERIC.some((x) => x.model === s.model));
    if (same || !isWord) add('model', same ? 'same' : isGeneral(t) ? 'blank' : 'differs', isGeneral(t) ? '' : was, now);
  }

  const place = places.compare(d, s);
  const meant = places.read(s);
  if (place && meant) add('place', place, place === 'blank' && d.place.type === 'room' && !d.place.roomId && !d.place.spot ? '' : whereIs(site, d, true), s.ours ? s.where.place : places.wordsOf(meant));

  const words = (status: Device['status'], flag: string): string => (flag ? `${STATUS_WORDS[status]}: ${flag}` : STATUS_WORDS[status]);
  if (s.status && s.status !== d.status) add('status', !s.ours && d.status === 'to-confirm' ? 'blank' : 'differs', words(d.status, d.flag), words(s.status, s.flag), { status: s.status, flag: s.flag });
  else {
    if (s.status) add('status', 'same', '', '');
    if (s.flag && (s.ours || d.status === 'flagged')) add('flag', s.flag === d.flag || isMangled(d.flag, s.flag) ? 'same' : d.flag ? 'differs' : 'blank', d.flag, s.flag, { flag: s.flag });
  }
  return out;
}

const WEIGHT: Partial<Record<DeviceFact, number>> = { serial: 8, asset: 8, ip: 4, hostname: 4, place: 3 };
/** How well a row suits a device, for telling several with one name apart. */
export const scoreOf = (facts: Fact[]): number => facts.reduce((sum, { fact, is }) => sum + (is === 'blank' ? 0 : is === 'same' ? 1 : -1) * (WEIGHT[fact] ?? 1), 0);
