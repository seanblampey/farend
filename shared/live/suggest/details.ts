// Things the network knows about a recorded device that the record has wrong or blank.
import { findModel } from '../../library/index.ts';
import { portsOf } from '../../lookup.ts';
import { tidyMac } from '../../make.ts';
import { whyNot } from '../../ops.ts';
import { DevicePatch, type Device, type Host, type SwitchView, type Template } from '../../schema.ts';
import { count, listOf } from '../../words.ts';
import { SILENT, matchIsCertain } from '../match.ts';
import { hasIp, hostnameOf, mainIp, modelWords, plainIp } from '../names.ts';
import { switchFor } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import { comesAndGoes } from '../visitors.ts';
import { socketOf, type Facts } from './facts.ts';
import { about, base, blankWords, fillIn, pairOf, sentence, update, type Pair } from './fill-in.ts';
import { codeFor, findingId } from './ids.ts';
import { byName, portWords, reasons, sentences } from './say.ts';

const FILL_IN = 3; // more devices than this with only a name to give or blanks to fill get one suggestion between them
const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Something small for one device. Many of the same go together. */
type Small = { d: Device; h: Host; patch: DevicePatch; goesBy: string };

export function detailFindings(f: Facts): Suggestion[] {
  const out: Suggestion[] = [];
  const [names, blanks]: Small[][] = [[], []];
  for (const d of f.site.devices) {
    const h = f.hostOf(d.id);
    if (!h || f.isHidden(h) || SILENT.has(d.kind)) continue;
    const pair = pairOf(d, h);
    if (pair.isSwapped) {
      // Paired by name alone. With its old address too it must have been replaced. Otherwise it may only be on its other network card.
      if (h.online && !h.privateMac && d.ip && !pair.hasMoved) out.push(replaced(d, h));
      continue;
    }
    const moved = pair.hasMoved && newAddress(f, d, h);
    if (moved) out.push(moved);
    const view = switchFor(f.site, f.live, d.id);
    const wrong = view && otherSerial(d, view);
    if (wrong) out.push(wrong);
    if (f.known.has(d.id)) continue; // ./known-now.ts has all the rest
    const news = learned(f, d, pair, view);
    if (news) out.push(news);
    if (news && !f.isTurnedDown(news.id)) continue;
    const better = f.names.get(d.id);
    if (better?.goesBy) names.push({ d, h, patch: { ...pair.patch, name: better.name }, goesBy: better.goesBy });
    else if (pair.hasBlanks) blanks.push({ d, h, patch: pair.patch, goesBy: '' });
  }
  for (const h of f.live.hosts) {
    const s = f.strangers.get(h.key);
    if (s?.is === 'replacement') out.push(replaced(s.of, h));
    if (s?.is === 'unaddressed') out.push(foundAddress(f, s.of, h, portWords(f.site, socketOf(s.at)), s.at.sight.because));
  }
  return [...out, ...[names, blanks].flatMap((list) => (list.length > FILL_IN ? [many(list)] : list.map(one)))];
}

function one({ d, h, patch, goesBy }: Small): Suggestion {
  return {
    ...base, id: findingId('details', d.id, goesBy ? 'name' : 'blanks', codeFor(goesBy || JSON.stringify([patch.ip, patch.mac, patch.hostname]))), kind: 'details',
    title: goesBy ? `The network has a name for ${d.name}` : `The network can fill in blanks for ${d.name}`,
    detail: `${sentence(blankWords(patch, goesBy))} The record leaves that out.`,
    because: reasons(h.online ? `${d.name} answered the last scan` : `${d.name} has answered before`), confidence: matchIsCertain(d, h) ? 'certain' : 'likely',
    ops: update(d, patch), about: about(d),
  };
}

function many(list: Small[]): Suggestion {
  const sorted = [...list].sort((a, b) => byName(a.d, b.d));
  const each = (say: (x: Small) => string): string => listOf(sorted.map(say), 4);
  const [id, title, detail] = list[0].goesBy
    ? ['names', 'has names for', `${each((x) => `${x.d.name} goes by ${x.goesBy}`)}. The record leaves that out.`]
    : ['blanks', 'can fill in blanks for', `Addresses, hardware addresses (MAC) and network names for ${each((x) => x.d.name)}. Nothing already in the record changes.`];
  return {
    ...base, id: findingId('details', id), kind: 'details', title: `The network ${title} ${count(list.length, 'device')}`, detail,
    because: ['They have all answered a scan'], confidence: list.every((x) => matchIsCertain(x.d, x.h)) ? 'certain' : 'likely',
    ops: sorted.flatMap((x) => update(x.d, x.patch)), about: { type: 'site' },
  };
}

function newAddress(f: Facts, d: Device, h: Host): Suggestion | null {
  const was = plainIp(d.ip);
  const now = mainIp(h);
  if (!h.online || !was || !now || hasIp(h, was) || comesAndGoes(d, h)) return null;
  // Only if somebody looked for it at the old address, and the new one is one it was given rather than one it made up.
  if (!f.wasScanned(was) || now.startsWith('169.254.') || was.includes(':') !== now.includes(':')) return null;
  const sameHardware = tidyMac(d.mac) !== '' && tidyMac(d.mac) === tidyMac(h.mac);
  const link = d.link.includes(`//${d.ip}`) ? d.link.replace(`//${d.ip}`, `//${now}`) : d.link;
  const isNewLink = link !== d.link && DevicePatch.shape.link.safeParse(link).success;
  // Something without a name of its own goes by 'Camera at 10.20.0.41', which would now be wrong.
  const name = f.names.get(d.id)?.name ?? d.name.split(' ').map((word) => (word === d.ip ? now : word)).join(' ');
  return {
    ...base, id: findingId('new-address', d.id, now), kind: 'new-address', title: `${d.name} has a new address`,
    detail: `The record says ${d.ip}. ${sameHardware ? 'The same hardware' : 'Something with the same name'} now answers at ${now}, and nothing of its answers at the old one.`,
    because: reasons(sameHardware ? `Its hardware address (MAC) is still ${tidyMac(d.mac)}` : `It calls itself ${hostnameOf(h)}`),
    confidence: sameHardware ? 'certain' : 'likely', ops: update(d, { ip: now, ...(isNewLink && { link }), ...(name !== d.name && { name: name.slice(0, 120).trim() }) }), about: about(d),
  };
}

/** The serial number is the surest sign that a switch has been swapped for another just like it. */
function otherSerial(d: Device, view: SwitchView): Suggestion | null {
  const serial = view.serial.trim();
  if (!plain(serial) || !plain(d.serial) || plain(serial) === plain(d.serial)) return null;
  return {
    ...base, id: findingId('details', d.id, 'serial', codeFor(serial)), kind: 'details', tone: 'look', title: `${d.name} has a different serial number`,
    detail: `The record says ${d.serial}. It says ${serial} itself, so it may have been replaced.`, because: ['It gave its own serial number'], confidence: 'certain',
    ops: update(d, { serial }), about: about(d),
  };
}

/** A serial number or model the record is missing, with any other blanks filled in along the way. */
function learned(f: Facts, d: Device, { h, patch: blanks, serial: said }: Pair, view: SwitchView | null): Suggestion | null {
  const serial = d.serial ? '' : view?.serial.trim() || said;
  const model = newModel(f, d, (view?.maker || h.maker).trim(), (view?.model || h.model).trim());
  if (!serial && !model) return null;
  const firmware = view?.firmware.trim().slice(0, 160).trim();
  const better = f.names.get(d.id);
  const patch: DevicePatch = { ...blanks, ...(better && { name: better.name }), ...(serial && { serial }), ...(!d.firmware && firmware && { firmware }), ...(model && { templateId: model.template.id }) };
  const parts = [model && `its model is ${model.words}`, serial && `its serial number is ${serial}`, better?.goesBy && `it goes by ${better.goesBy}`].filter((x): x is string => !!x);
  return {
    ...base, id: findingId('details', d.id, [serial && 'serial', model && 'model'].filter(Boolean).join('-'), codeFor(`${serial} ${model?.words ?? ''}`)), kind: 'details',
    title: `The network knows the ${listOf([model && 'model', serial && 'serial number'].filter((x): x is string => !!x))} of ${d.name}`,
    detail: `${sentence(parts)} The record leaves that out.`, because: reasons(view ? 'It told us when it was asked about its ports' : 'It says so itself'),
    confidence: matchIsCertain(d, h) ? 'certain' : 'likely', ops: [...(model?.isNew ? [{ op: 'template.put' as const, template: model.template }] : []), ...update(d, patch)], about: about(d),
  };
}

/** Everyday equipment has no maker or model. When the network knows them, use the real drawing if everything plugged in still fits it, or put the names on the one in use. */
function newModel(f: Facts, d: Device, maker: string, model: string): { template: Template; words: string; isNew: boolean } | null {
  const now = f.site.templates[d.templateId];
  if (!model || !now || now.maker || now.custom || !plain(model)) return null;
  if ([now.model, d.name, d.notes].some((text) => plain(text).includes(plain(model)))) return null;
  const words = modelWords(maker, model);
  const promised = [...f.promised].filter((key) => key.startsWith(`${d.id}/`)).map((key) => key.split('/')[1]);
  const needed = new Set([...promised, ...Object.keys(d.ports), ...(f.l.cablesOf.get(d.id) ?? []).flatMap((c) => [c.a, c.b].flatMap((e) => (e.type === 'port' && e.deviceId === d.id ? [e.portId] : [])))]);
  const named: Template = { ...now, id: `t_${codeFor(`${now.id} ${maker} ${model}`)}`, maker: maker.slice(0, 160).trim(), model: model.slice(0, 120).trim(), source: '', custom: true };
  const real = findModel(maker, model);
  for (const drawn of real?.kind === now.kind ? [real, named] : [named]) {
    const template = f.site.templates[drawn.id] ?? drawn;
    const has = portsOf(template);
    const fits = [...needed].every((p) => has.has(p)) && !whyNot({ ...f.site, templates: { ...f.site.templates, [template.id]: template } }, { ...d, templateId: template.id });
    if (fits) return { template, words, isNew: !f.site.templates[template.id] };
  }
  return null;
}

function replaced(d: Device, h: Host): Suggestion {
  const mac = tidyMac(h.mac);
  return {
    ...base, id: findingId('details', d.id, 'replaced', h.key), kind: 'details', tone: 'look', title: `${d.name} looks like it has been replaced`,
    detail: sentences(
      `Something at ${d.ip} goes by the same name, but its hardware address (MAC) is ${mac} and the record has ${tidyMac(d.mac)}.`,
      d.serial && `Check its serial number as well: the record still has ${d.serial}.`,
    ),
    because: reasons(`It calls itself ${hostnameOf(h)}`, `It has the address the record gives ${d.name}`), confidence: 'likely',
    ops: update(d, { ...fillIn(d, h), mac }), about: about(d),
  };
}

function foundAddress(f: Facts, d: Device, h: Host, port: string, because: string): Suggestion {
  const patch = fillIn(d, h);
  return {
    ...base, id: findingId('details', d.id, 'found', h.key), kind: 'details', title: `The network has found ${d.name}`,
    detail: `The record has it on ${port} but not its address. What answers on that port tells us ${listOf(blankWords(patch))}.`,
    because: reasons(because), confidence: h.kind === d.kind ? 'likely' : 'guess', ops: update(d, patch), about: about(d),
  };
}
