// Things on the network that nobody has written down.
import { findModel, standIn } from '../../library/index.ts';
import { makeDevice, tidyMac } from '../../make.ts';
import type { Device, DeviceKind, Host, Op, SwitchView, Template } from '../../schema.ts';
import { DEVICE_KINDS, aKind, listOf } from '../../words.ts';
import { isNetwork } from '../equipment.ts';
import { SILENT } from '../match.ts';
import { hostTitle, hostnameOf, linkOf, mainIp, modelWords, plainIp } from '../names.ts';
import { isSharedMac, networkOf, seenThrough } from '../network.ts';
import { leadingTo, recordedFarEnd, socketOn, socketsFor, type HeardAt } from '../paths.ts';
import { isUnreal } from '../port-names.ts';
import { once } from '../remember.ts';
import type { Suggestion } from '../types.ts';
import { isVisitor } from '../visitors.ts';
import { nameOf, socketOf, type Facts, type Place } from './facts.ts';
import { findingId, idFor } from './ids.ts';
import { join, leadIn, looseEnd } from './leads.ts';
import { portWords, reasons, sentences } from './say.ts';
import { provenPlace } from './strangers.ts';

/** What it says about itself, tidied up. */
const about = once((h: Host) => ({ title: hostTitle(h), ip: mainIp(h), mac: tidyMac(h.mac), hostname: hostnameOf(h), link: linkOf(h) }));
const addressOf = once((d: Device) => plainIp(d.ip));

/** Looked up once for all of them, because the first scan of a big site can find thousands. */
type Around = {
  views: Map<string, SwitchView>;
  /** By address: which recorded device is meant to have it. */
  owners: Map<string, Device>;
  /** By hardware address: the port that leads to it. */
  leads: Map<string, HeardAt>;
  isOneOfMany: (title: string) => boolean;
};

export function newDeviceFindings(f: Facts): Suggestion[] {
  const strangers = f.live.hosts.filter((h) => f.strangers.get(h.key)?.is === 'new');
  if (!strangers.length) return [];
  const titles = new Map<string, number>();
  for (const h of strangers) titles.set(about(h).title, (titles.get(about(h).title) ?? 0) + 1);
  for (const d of f.site.devices) { const n = titles.get(d.name); if (n) titles.set(d.name, n + 1); }
  const around: Around = {
    views: new Map(f.live.switches.map((v) => [v.hostKey, v])), owners: new Map(f.site.devices.map((d) => [addressOf(d), d])), leads: leadingTo(f.site, f.live, strangers),
    isOneOfMany: (title) => (titles.get(title) ?? 0) > 1,
  };
  return strangers.filter(isWorthAdding).map((h) => newDevice(f, h, around));
}

function isWorthAdding(h: Host): boolean {
  if (!about(h).mac && !about(h).ip) return false; // nothing to know it by next time
  return !isSharedMac(h.mac) && !isVisitor(h);
}

/** What to draw it as: the real model when we have it, otherwise something of the right kind and size. */
function equipmentFor(f: Facts, h: Host, view: SwitchView | undefined): { kind: DeviceKind; template: Template; isNew: boolean; /** What it says it is, when we have no drawing of that. */ saysItIs: string } {
  const ports = view?.ports.filter((p) => isNetwork(p.kind) && !isUnreal(p.name)).length ?? 0;
  const [maker, name] = [(h.maker || view?.maker || '').trim(), (h.model || view?.model || '').trim()];
  const model = name ? findModel(maker, name) : null;
  const kind = model?.kind ?? (SILENT.has(h.kind) ? 'other' : h.kind);
  const drawn = model ?? standIn(kind, ports);
  const template = f.site.templates[drawn.id];
  return { kind, template: template ?? drawn, isNew: !template, saysItIs: model ? '' : modelWords(maker, name) };
}

function newDevice(f: Facts, h: Host, { views, owners, leads, isOneOfMany }: Around): Suggestion {
  const view = views.get(h.key);
  const { kind, template, isNew, saysItIs } = equipmentFor(f, h, view);
  const { title, ip, mac, hostname, link } = about(h);
  const owner = ip && owners.get(plainIp(ip));
  const name = isOneOfMany(title) && !title.includes(ip || h.mac) ? `${title.slice(0, 70).trim()} at ${ip || h.mac}` : title;
  const device = makeDevice({
    id: idFor('d', h.key, (id) => f.l.device.has(id)), name, kind, templateId: template.id, place: { type: 'room', roomId: null, spot: '' },
    ip, mac, hostname, link, serial: view?.serial.trim() ?? '', firmware: view?.firmware.trim().slice(0, 160).trim() ?? '',
    notes: saysItIs && `Model, as it gave it to the network: ${saysItIs}`,
  });
  const place = h.wifiVia ? null : provenPlace(f, h);
  const cable = place && cableTo(f, h, place, device, template);
  const ops: Op[] = [...(isNew ? [{ op: 'template.put' as const, template }] : []), { op: 'device.add', device }, ...(cable ? [cable] : [])];
  return {
    id: findingId('new-device', h.key), kind: 'new-device', title: `${name} is on the network but not in the record`,
    detail: sentences(whatItIs(h, ip), whereItIs(f, h, place, leads.get(h.mac)), owner && `The record has that address as ${owner.name}’s.`), because: reasons(place?.sight.because, ...(h.because.length ? h.because.slice(0, 3) : ['It answered the last scan'])),
    confidence: device.mac && !h.privateMac ? 'certain' : 'likely', tone: 'look', ops, action: 'Add to the record', about: { type: 'host', key: h.key },
  };
}

function cableTo(f: Facts, h: Host, place: Place, device: Device, template: Template): Op | null {
  const near = looseEnd(f.site, socketOf(place));
  const portId = socketOn(template, place.sight.farPort, place.port.kind) ?? socketsFor(template, place.port.kind)[0]?.id;
  if (!near || !portId) return null;
  return join(near, { type: 'jack', at: { deviceId: device.id, portId, side: 'front' }, isFurther: false }, idFor('c', `${h.key} ${place.sw.deviceId} ${place.portId}`, (id) => f.l.cable.has(id)), leadIn(place.port));
}

function whatItIs(h: Host, ip: string): string {
  const at = ip ? ` It answers at ${ip}.` : '';
  if (h.kind === 'other') return `Nothing it says gives away what it is${h.maker ? `, but its network card was made by ${h.maker}` : ''}.${at}`;
  return `It looks like ${aKind(h.kind)}${h.maker ? ` made by ${h.maker}` : ''}.${at}`;
}

function whereItIs(f: Facts, h: Host, place: Place | null, leads: HeardAt | undefined): string {
  if (h.wifiVia) {
    const ap = networkOf(f.live).host.get(h.wifiVia);
    return ap ? `It is on the Wi-Fi, through ${nameOf(f, ap)}.` : 'It is on the Wi-Fi.';
  }
  if (!place) return leads ? whereToLook(f, h, leads) : '';
  const here = portWords(f.site, socketOf(place));
  const near = looseEnd(f.site, socketOf(place));
  if (near?.type === 'words') return `It is on the end of the cable from ${here} to “${near.text}”.`;
  if (near?.isFurther) return `It is on ${here}. The record follows that cable as far as ${portWords(f.site, near.at)} and stops.`;
  if (near) return `It is plugged into ${here}, where the record has nothing.`;
  const far = recordedFarEnd(f.site, socketOf(place));
  return `It is plugged into ${here}${far ? `, where the record has ${f.l.device.get(far.deviceId)?.name}` : ''}.`;
}

/** Something behind a phone or a simple switch can't be pinned to a socket, but the port it is heard on is the place to start. */
function whereToLook(f: Facts, h: Host, at: HeardAt): string {
  const socket = { deviceId: at.sw.deviceId, portId: at.portId };
  const far = recordedFarEnd(f.site, socket);
  const first = far && f.l.device.get(far.deviceId);
  if (first && DEVICE_KINDS[first.kind].forwards) return `It is somewhere past ${first.name}, on ${portWords(f.site, socket)}.`;
  const others = seenThrough(f.live, at.sw.view, at.port).filter((x) => x !== h).map((x) => nameOf(f, x));
  return `${portWords(f.site, socket)} hears it${others.length ? `, along with ${listOf(others, 3)}` : ''}.`;
}
