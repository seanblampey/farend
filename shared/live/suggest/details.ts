// Things the network knows about a recorded device that the record has wrong or blank.
import { findModel } from '../../library/index.ts';
import { portsOf } from '../../lookup.ts';
import { tidyMac } from '../../make.ts';
import { whyNot } from '../../ops.ts';
import { DevicePatch, type Device, type Host, type Op, type SwitchView, type Template } from '../../schema.ts';
import { capital, count, listOf } from '../../words.ts';
import { SILENT, matchIsCertain } from '../match.ts';
import { hasIp, hostnameOf, linkOf, mainIp, modelWords, plainIp, plainName } from '../names.ts';
import { switchFor } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import { comesAndGoes } from '../visitors.ts';
import { socketOf, type Facts } from './facts.ts';
import { codeFor, findingId } from './ids.ts';
import { byName, portWords, reasons, sentences } from './say.ts';

const FILL_IN = 3; // more devices than this with only blanks to fill get one suggestion between them
const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** What a device and the host it is matched to tell between the two of them, whatever else there is. */
type Pair = { h: Host; /** The hardware is not what was written down. */ isSwapped: boolean; /** Where it was is not among its addresses. */ hasMoved: boolean; serial: string; patch: DevicePatch; hasBlanks: boolean };
const pairs = new WeakMap<Device, Pair>();
/** Remembered until the device is matched to another host, or either of them says something else. That is hardly ever, and there can be thousands. */
function pairOf(d: Device, h: Host): Pair {
  let p = pairs.get(d);
  if (p?.h === h) return p;
  const [was, now] = d.mac === h.mac ? ['', ''] : [tidyMac(d.mac), tidyMac(h.mac)];
  const patch = fillIn(d, h);
  p = {
    h, isSwapped: was !== '' && now !== '' && was !== now, hasMoved: d.ip !== '' && !h.ips.includes(d.ip) && !hasIp(h, plainIp(d.ip)),
    serial: d.serial ? '' : serialIn(h), patch, hasBlanks: hasBlanks(d, patch),
  };
  pairs.set(d, p);
  return p;
}

export function detailFindings(f: Facts): Suggestion[] {
  const out: Suggestion[] = [];
  const blanks: { d: Device; h: Host; patch: DevicePatch }[] = [];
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
    const known = learned(f, d, pair, view);
    if (known) out.push(known);
    else if (pair.hasBlanks) blanks.push({ d, h, patch: pair.patch });
  }
  for (const h of f.live.hosts) {
    const s = f.strangers.get(h.key);
    if (s?.is === 'replacement') out.push(replaced(s.of, h));
    if (s?.is === 'unaddressed') out.push(foundAddress(f, s.of, h, portWords(f.site, socketOf(s.at)), s.at.sight.because));
  }
  return [...out, ...(blanks.length > FILL_IN ? [manyBlanks(blanks)] : blanks.map(oneBlank))];
}

const update = (d: Device, patch: DevicePatch): Op[] => [{ op: 'device.update', id: d.id, patch }];
const base = { ops: [] as Op[], action: 'Update the record', tone: 'tidy' as const };
const about = (d: Device): Suggestion['about'] => ({ type: 'device', id: d.id });

/** Blanks in the record that the network can fill. Never overwrites anything. */
function fillIn(d: Device, h: Host): DevicePatch {
  const patch: DevicePatch = {};
  const [ip, mac, hostname, link] = [h.online ? mainIp(h) : '', h.privateMac ? '' : tidyMac(h.mac), hostnameOf(h), linkOf(h)];
  if (!d.ip && ip) patch.ip = ip;
  if (!d.mac && mac) patch.mac = mac;
  if (!d.hostname && hostname) patch.hostname = hostname;
  if (!d.link && link) patch.link = link;
  return patch;
}
/** A missing link, or a network name that only repeats the device's own name, is not worth bothering anyone about by itself. */
const hasBlanks = (d: Device, patch: DevicePatch): boolean =>
  Boolean(patch.ip ?? patch.mac) || (patch.hostname !== undefined && plainName(patch.hostname) !== plainName(d.name));

function blankWords(patch: DevicePatch): string {
  return listOf([patch.ip && `its address is ${patch.ip}`, patch.mac && `its hardware address (MAC) is ${patch.mac}`, patch.hostname && `it calls itself ${patch.hostname}`].filter((x): x is string => !!x));
}
const sentence = (s: string): string => `${capital(s)}.`;

function oneBlank({ d, h, patch }: { d: Device; h: Host; patch: DevicePatch }): Suggestion {
  return {
    ...base, id: findingId('details', d.id, 'blanks', codeFor(JSON.stringify([patch.ip, patch.mac, patch.hostname]))), kind: 'details',
    title: `The network can fill in blanks for ${d.name}`, detail: `${sentence(blankWords(patch))} The record leaves that out.`,
    because: reasons(h.online ? `${d.name} answered the last scan` : `${d.name} has answered before`), confidence: matchIsCertain(d, h) ? 'certain' : 'likely',
    ops: update(d, patch), about: about(d),
  };
}

function manyBlanks(blanks: { d: Device; h: Host; patch: DevicePatch }[]): Suggestion {
  const sorted = [...blanks].sort((a, b) => byName(a.d, b.d));
  return {
    ...base, id: findingId('details', 'blanks'), kind: 'details', title: `The network can fill in blanks for ${count(blanks.length, 'device')}`,
    detail: `Addresses, hardware addresses (MAC) and network names for ${listOf(sorted.map((b) => b.d.name), 4)}. Nothing already in the record changes.`,
    because: ['They have all answered a scan'], confidence: blanks.every((b) => matchIsCertain(b.d, b.h)) ? 'certain' : 'likely',
    ops: sorted.flatMap((b) => update(b.d, b.patch)), about: { type: 'site' },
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
  const name = d.name.split(' ').map((word) => (word === d.ip ? now : word)).join(' ');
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

/** Finds 'Serial number: ABC123' in what a device says about itself. Nothing, if it mentions more than one. */
export function serialIn(h: Host): string {
  const pattern = /\b(?:serial(?:\s*(?:number|no\.?))?|s\/n)\s*[:=#]?\s*((?=[A-Z-]*\d)[A-Z0-9][A-Z0-9-]{4,39})\b/gi;
  const found = new Set([h.system, ...h.services.map((s) => s.detail)].flatMap((text) => [...text.matchAll(pattern)].map((m) => m[1])));
  return found.size === 1 ? [...found][0] : '';
}

/** A serial number or model the record is missing, with any other blanks filled in along the way. */
function learned(f: Facts, d: Device, { h, patch: blanks, serial: said }: Pair, view: SwitchView | null): Suggestion | null {
  const serial = d.serial ? '' : view?.serial.trim() || said;
  const model = newModel(f, d, (view?.maker || h.maker).trim(), (view?.model || h.model).trim());
  if (!serial && !model) return null;
  const firmware = view?.firmware.trim().slice(0, 160).trim();
  const patch: DevicePatch = { ...blanks, ...(serial && { serial }), ...(!d.firmware && firmware && { firmware }), ...(model && { templateId: model.template.id }) };
  const parts = [model && `its model is ${model.words}`, serial && `its serial number is ${serial}`].filter((x): x is string => !!x);
  return {
    ...base, id: findingId('details', d.id, [serial && 'serial', model && 'model'].filter(Boolean).join('-'), codeFor(`${serial} ${model?.words ?? ''}`)), kind: 'details',
    title: `The network knows the ${listOf([model && 'model', serial && 'serial number'].filter((x): x is string => !!x))} of ${d.name}`,
    detail: `${sentence(listOf(parts))} The record leaves that out.`, because: reasons(view ? 'It told us when it was asked about its ports' : 'It says so itself'),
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
    detail: `The record has it on ${port} but not its address. What answers on that port tells us ${blankWords(patch)}.`,
    because: reasons(because), confidence: h.kind === d.kind ? 'likely' : 'guess', ops: update(d, patch), about: about(d),
  };
}
