// Rows that are about the same device, in a list where that can happen. In Farend's own list every row is a device.
import { DEVICE_KINDS, STATUS_WORDS } from '../../words.ts';
import type { Problem } from '../limits.ts';
import { key } from '../rules.ts';
import type { Said } from './rows.ts';

const SURE = ['mac', 'serial', 'asset'] as const;
const WORDS = {
  kind: 'kind', model: 'model', ip: 'IP address', mac: 'hardware address (MAC)', hostname: 'hostname', serial: 'serial number', asset: 'asset tag', firmware: 'firmware version', link: 'web page', status: 'status', flag: 'reason for its flag',
} as const;

const wordsFor = (s: Said, fact: keyof typeof WORDS): string => (fact === 'kind' ? (s.kind ? DEVICE_KINDS[s.kind].one : '') : fact === 'status' ? (s.status ? STATUS_WORDS[s.status] : '') : fact === 'model' ? `${s.maker} ${s.model}`.trim() : s[fact]);
/** Nothing that is only ever on one device is different. */
const agree = (a: Said, b: Said): boolean => SURE.every((fact) => !a[fact] || !b[fact] || key(a[fact]) === key(b[fact]));
const isSameName = (a: Said, b: Said): boolean => !!a.namedBy || !!b.namedBy || key(a.name) === key(b.name);

/** The first row wins, and later ones fill in what it left blank. */
function join(a: Said, b: Said, problems: Problem[]): void {
  if (a.namedBy && !b.namedBy) { a.name = b.name; a.namedBy = ''; }
  for (const fact of Object.keys(WORDS) as (keyof typeof WORDS)[]) {
    if (fact === 'model' ? !b.model : !b[fact]) continue;
    if (fact === 'model' ? !a.model : !a[fact]) Object.assign(a, fact === 'model' ? { maker: b.maker, model: b.model } : { [fact]: b[fact] });
    else if (key(wordsFor(a, fact)) !== key(wordsFor(b, fact))) problems.push({ row: b.n, message: `Row ${a.n} gives this device another ${WORDS[fact]}, so ${wordsFor(b, fact)} was left out.` });
  }
  a.kindWords ||= b.kindWords;
  if (!Object.values(a.where).some(Boolean)) a.where = b.where;
  if (b.notes && !a.notes.includes(b.notes)) a.notes = [a.notes, b.notes].filter(Boolean).join('\n').slice(0, 4000);
  a.extra ||= b.extra;
}

/** One entry for each device. Rows only go together when a hardware address, a serial number or an asset tag says so. */
export function joinRows(rows: Said[], problems: Problem[]): Said[] {
  const seen = new Map<string, Said[]>();
  const out: Said[] = [];
  for (const s of rows) {
    const marks = s.ours ? [] : SURE.flatMap((fact) => (s[fact] ? [`${fact} ${key(s[fact])}`] : []));
    if (!s.ours && s.namedBy && s.ip) marks.push(`ip ${s.ip}`); // with no name to go by either, that is all there is
    const others = marks.flatMap((mark) => seen.get(mark) ?? []);
    const same = others.find((x) => agree(x, s) && isSameName(x, s));
    if (same) join(same, s, problems);
    else {
      // One address on two things is a slip in the sheet.
      const other = s.mac && !s.ours ? others.find((x) => x.mac === s.mac) : undefined;
      if (other) { problems.push({ row: s.n, message: `Row ${other.n} has the same hardware address (MAC) for ${other.name}, so it was left out here. The device still goes in.` }); s.mac = ''; }
      out.push(s);
    }
    for (const mark of marks) seen.set(mark, [...(seen.get(mark) ?? []), same ?? s].slice(-20));
  }
  return out;
}
