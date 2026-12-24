// What each row of a list of devices says, cell by cell.
import { DevicePatch, type DeviceKind, type Status } from '../../schema.ts';
import { DEVICE_KINDS, STATUS_WORDS } from '../../words.ts';
import { ipsIn, readMac } from '../addresses.ts';
import { withHeading } from '../cable-rows.ts';
import { readStatus } from '../cells.ts';
import type { DeviceFact } from '../columns.ts';
import { readUnit } from '../device-headings.ts';
import { plainHeading } from '../headings.ts';
import { readKind } from '../kinds.ts';
import type { Problem } from '../limits.ts';
import { isNothing, isUnsure } from '../marks.ts';
import { unguard } from '../rules.ts';
import type { Opened } from '../sheet.ts';
import { tidy } from '../table.ts';

/** The words about where something is. A rack and a unit can come in columns of their own or with the place. */
export type Where = { place: string; room: string; rack: string; u: number };
export type Said = {
  n: number;
  /** Just as Farend wrote it, so every word in it is meant. */
  ours: boolean;
  name: string;
  /** What it goes by when the sheet has no name for it. '' when it has. */
  namedBy: '' | 'hostname' | 'asset tag' | 'address' | 'serial number';
  kind: DeviceKind | null;
  /** The words the kind was read from. '24-port switch' says more than that it is a switch. */
  kindWords: string;
  maker: string; model: string;
  where: Where;
  ip: string; mac: string; hostname: string; serial: string; asset: string; firmware: string; link: string;
  status: Status | null;
  flag: string; notes: string;
  /** Words with nowhere of their own to go, for the notes of something new. What is on record already has better ones. */
  extra: string;
};

const [KIND_OF, STATUS_OF] = [new Map(Object.entries(DEVICE_KINDS).map(([k, w]) => [w.one, k as DeviceKind])), new Map(Object.entries(STATUS_WORDS).map(([k, w]) => [w, k as Status]))];
const JUST_NOTES = /^(notes?|comments?|remarks?|description|details|info(rmation)?)$/;
const LONGEST = 160;
const isLink = (s: string): boolean => DevicePatch.shape.link.safeParse(s).success;
/** A web page to log in at. People leave the http:// off. */
function readLink(s: string): string {
  if (isLink(s)) return s;
  const more = `http://${s}`;
  return /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(s) && isLink(more) ? more : '';
}

export function deviceRows(sheet: Opened, problems: Problem[]): Said[] {
  const { columns, heads, isOurs } = sheet;
  const at = (fact: DeviceFact): number[] => columns.get(`device.${fact}`) ?? [];
  const raw = (cells: string[], i: number): string => unguard((cells[i] ?? '').slice(0, 8000).replace(/\r\n?/g, '\n')).slice(0, 4000);

  const readOurs = (n: number, cells: string[]): Said => {
    const cell = (fact: DeviceFact): string => raw(cells, at(fact)[0] ?? -1).trim();
    const facts = Object.fromEntries((['maker', 'model', 'mac', 'ip', 'hostname', 'serial', 'asset', 'firmware', 'link', 'flag'] as const).map((f) => [f, cell(f)])) as Pick<Said, 'maker' | 'model' | 'mac' | 'ip' | 'hostname' | 'serial' | 'asset' | 'firmware' | 'link' | 'flag'>;
    const place = cell('place');
    return {
      n, ours: true, name: cell('name').slice(0, 120).trim(), namedBy: '', ...facts, ip: facts.ip.toLowerCase(), kind: KIND_OF.get(cell('kind')) ?? null, kindWords: '', status: STATUS_OF.get(cell('status')) ?? null,
      where: { place: place === 'Not placed yet' ? '' : place, room: '', rack: '', u: 0 }, notes: raw(cells, at('notes')[0] ?? -1), extra: '',
    };
  };

  const readTheirs = (n: number, cells: string[]): Said => {
    /** What doesn't fit anywhere else goes in the notes rather than nowhere. */
    const lost: string[] = [];
    const clean = (i: number): string => { const s = tidy(raw(cells, i)); return isNothing(s) || isUnsure(s) ? '' : s; };
    const cell = (fact: DeviceFact): string => clean(at(fact)[0] ?? -1);
    const line = (fact: DeviceFact, word: string, most = LONGEST): string => { const s = cell(fact); if (s.length > most) lost.push(`${word}: ${s}.`); return s.slice(0, most).trim(); };
    const checked = (fact: 'ip' | 'mac' | 'link', what: string, read: (s: string) => string): string => {
      const typed = cell(fact);
      if (!typed || (fact === 'ip' && /^(dhcp|dynamic|static|auto|automatic|reserved|manual)$/i.test(typed))) return '';
      const value = read(typed);
      if (!value) problems.push({ row: n, message: `${typed.slice(0, 60)} is not ${what}, so it was left out. The device still goes in.` });
      return value;
    };
    const [ip = '', ...others] = ipsIn(cell('ip'));
    if (!ip) checked('ip', 'an IP address', () => '');
    if (others.length) lost.push(`Other addresses: ${others.join(', ')}.`);
    const mac = checked('mac', 'a hardware address (MAC)', readMac);
    const link = checked('link', 'a web address', readLink);
    const [kindWords, statusWords, maker, model] = [cell('kind'), cell('status'), line('maker', 'Maker'), line('model', 'Model', 120)];
    const kind = readKind(kindWords);
    const flag = line('flag', 'Flagged because');
    const status = readStatus(statusWords);
    if (statusWords && !status) lost.push(`Status: ${statusWords}.`);
    const extra = [kindWords && !kind && `Kind: ${kindWords}.`, maker && !model && `Maker: ${maker}.`].filter(Boolean).join(' ');
    const [hostname, serial, asset, firmware] = [line('hostname', 'Hostname'), line('serial', 'Serial number'), line('asset', 'Asset tag'), line('firmware', 'Firmware')];
    const notes = at('notes').flatMap((i) => {
      const s = clean(i);
      return !s ? [] : !heads[i] || JUST_NOTES.test(plainHeading(heads[i])) ? [raw(cells, i).trim()] : [`${heads[i]}: ${s}`];
    });
    const place = at('place').map((i) => withHeading(heads[i] ?? '', clean(i))).filter(Boolean).join(', ');
    const [roomAt = -1, rackAt = -1] = [at('room')[0], at('rack')[0]];
    // A router that doesn't know a name puts the address there instead.
    const typed = line('name', 'Name', 120);
    const isAddress = !!typed && (readMac(typed) === mac || ipsIn(typed)[0] === ip) && (!!readMac(typed) || !!ipsIn(typed).length);
    const [name, namedBy]: [string, Said['namedBy']] = typed && !isAddress ? [typed, ''] : hostname ? [(ipsIn(hostname).length ? hostname : hostname.split('.')[0]).slice(0, 120), 'hostname'] : asset ? [asset.slice(0, 120), 'asset tag'] : ip || mac ? [ip || mac, 'address']
      : serial ? [`${kind ? `${DEVICE_KINDS[kind].one} ` : ''}${serial}`.slice(0, 120), 'serial number'] : ['', ''];
    return {
      n, ours: false, name: name.trim(), namedBy, kind: kind === 'other' ? null : kind, kindWords, maker: model ? maker : '', model, ip, mac, hostname, serial, asset, firmware, link, flag,
      status: status === 'passing' ? null : status ?? (flag ? 'flagged' : null),
      where: { place, room: withHeading(heads[roomAt] ?? '', clean(roomAt)), rack: withHeading(heads[rackAt] ?? '', clean(rackAt)), u: readUnit(cell('u')) },
      notes: [...notes, lost.join(' ')].filter(Boolean).join('\n').slice(0, 4000), extra,
    };
  };
  return sheet.under.map(({ n, cells }) => (isOurs(cells) ? readOurs(n, cells) : readTheirs(n, cells)));
}
