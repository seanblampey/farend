// Boxes nobody could put a name to when they were written down, now that the network can say what they are.
import { movesTo, swapOps, type Moves } from '../../carry.ts';
import { whyNot } from '../../ops.ts';
import type { Device, DevicePatch, Host, Site, SiteLive } from '../../schema.ts';
import { networkMap } from '../../trace.ts';
import { aKind } from '../../words.ts';
import { matchHosts, matchIsCertain } from '../match.ts';
import { hostTitle, isNameless } from '../names.ts';
import { whereSeen } from '../paths.ts';
import { switchFor } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import { drawnAs, type DrawnAs } from './drawn-as.ts';
import type { Facts } from './facts.ts';
import { about, base, blankWords, pairOf, sentence, update } from './fill-in.ts';
import { codeFor, findingId } from './ids.ts';
import { reasons, sentences } from './say.ts';

const LONGEST_NOTE = 4000; // what the data shape allows

export type KnownNow = { id: string; h: Host; as: DrawnAs; /** Where its cables go on the new drawing. */ moves: Moves };

/** By device id. Leaves out what somebody has said no to, what would lose a cable by it, and what wouldn't fit where it is. */
export function knownNow(site: Site, live: SiteLive): Map<string, KnownNow> {
  const known = new Map<string, KnownNow>();
  const no = new Set(live.dismissed);
  const { host } = matchHosts(site, live);
  for (const d of site.devices) {
    const now = site.templates[d.templateId];
    if (d.kind !== 'other' || !now || now.kind !== 'other' || now.maker || now.custom) continue; // somebody has chosen what it is
    const h = host.get(d.id);
    const as = h && !pairOf(d, h).isSwapped && drawnAs(site, h, switchFor(site, live, d.id));
    if (!as || as.kind === 'other') continue;
    const id = findingId('details', d.id, 'what', codeFor(`${as.kind} ${as.template.id}`));
    const moves = movesTo(site, d, as.template);
    if (no.has(id) || moves.lost.length || whyNot({ ...site, templates: { ...site.templates, [as.template.id]: as.template } }, { ...d, templateId: as.template.id })) continue;
    known.set(d.id, { id, h, as, moves });
  }
  return known;
}

export function knownNowFindings(f: Facts): Suggestion[] {
  if (!f.known.size) return [];
  const missing = missingCables(f);
  return [...f.known].flatMap(([id, k]) => {
    // When something else would move one of its cables, that comes first.
    if (f.l.cablesOf.get(id)?.some((c) => f.promised.has(c.id))) return [];
    return whatItIs(f, f.l.device.get(id) as Device, k, missing.has(id));
  });
}

function whatItIs(f: Facts, d: Device, { id, h, as, moves }: KnownNow, hasMore: boolean): Suggestion {
  const view = switchFor(f.site, f.live, d.id);
  const { patch: blanks, serial: said } = pairOf(d, h);
  const serial = d.serial ? '' : view?.serial.trim() || said;
  const firmware = d.firmware ? '' : view?.firmware.trim().slice(0, 160).trim();
  const better = f.names.get(d.id);
  const name = better?.name ?? (isNameless(d.name) ? hostTitle(h) : '');
  const notes = as.note && !d.notes.includes(as.note) ? [d.notes, as.note].filter(Boolean).join('\n') : '';
  const patch: DevicePatch = { ...blanks, kind: as.kind, templateId: as.template.id, ...(name && { name }), ...(serial && { serial }), ...(firmware && { firmware }), ...(notes && notes.length <= LONGEST_NOTE && { notes }) };
  const news = [as.model && `its model is ${as.model}`, serial && `its serial number is ${serial}`].filter((x): x is string => !!x);
  const change = swapOps(f.site, d, as.template, moves, ...update(d, patch));
  const bringsDrawing = change.some((o) => o.op === 'template.put'); // it does when there are cables to move
  return {
    ...base, id, kind: 'details', title: `The network knows what ${d.name} is`,
    detail: sentences(`It looks like ${aKind(as.kind)}.`, sentence([...news, ...blankWords(blanks, better?.goesBy)]), hasMore && 'Its cables can go in the record after that.'),
    because: reasons(...(h.because.length ? h.because.slice(0, 3) : [h.online ? 'It answered the last scan' : 'It has answered before'])), confidence: matchIsCertain(d, h) ? 'certain' : 'likely',
    ops: as.isNew && !bringsDrawing ? [{ op: 'template.put', template: as.template }, ...change] : change, about: about(d),
  };
}

/** Which of them a switch has seen next to something the record doesn't join them to. */
function missingCables(f: Facts): Set<string> {
  const { linksOf } = networkMap(f.site);
  const missing = new Set<string>();
  const look = (box: string, other: string): void => {
    if (f.known.has(box) && !linksOf.get(box)?.some((k) => k.a.deviceId === other || k.b.deviceId === other)) missing.add(box);
  };
  for (const places of whereSeen(f.site, f.live).values()) for (const { sw, sight } of places) {
    const there = f.deviceOf(sight.host);
    if (there) { look(sw.deviceId, there.id); look(there.id, sw.deviceId); }
  }
  return missing;
}
