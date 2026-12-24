// What goes off when a power lead comes out or something stops, and what loses the internet along with it.
import { describeEnd, endKey, lookup, otherEnd, portInfo, portsOf, templateOf } from './lookup.ts';
import type { CableEnd, Device, Site } from './schema.ts';
import { cutOff } from './trace.ts';
import { count, listOf, takesPower } from './words.ts';

/** Where one of its power sockets gets its power. `from` is null when nobody has written that down. */
export type Feed = { portId: string; cableId: string; from: CableEnd | null };

export function feedsOf(site: Site, d: Device): Feed[] {
  return [...portsOf(templateOf(site, d)).values()].filter((p) => takesPower(p.kind)).map((p) => {
    const at = { deviceId: d.id, portId: p.id };
    const lead = lookup(site).cableAt.get(endKey(d.id, p.id));
    return { portId: p.id, cableId: lead?.id ?? '', from: lead ? otherEnd(lead, at) : null };
  });
}

/** Everything that gets power from it, and what one lead powers. */
function poweredBy(site: Site, { deviceId, cableId }: { deviceId?: string; cableId?: string }): string[] {
  const l = lookup(site);
  const lead = l.cable.get(cableId ?? '');
  const cables = deviceId ? l.cablesOf.get(deviceId) ?? [] : lead ? [lead] : [];
  return cables.flatMap((c) => [c.a, c.b]).flatMap((e) => (e.type === 'port' && e.deviceId !== deviceId && takesPower(portInfo(site, e.deviceId, e.portId)?.kind) ? e.deviceId : []));
}

/** Where its power comes from: 'Power strip outlet 3', 'Battery backup outlet 2 and Wall socket 2', or '' when nobody has written that down. */
export const supplyWords = (site: Site, d: Device): string => listOf(feedsOf(site, d).flatMap((f) => (f.from ? [describeEnd(site, f.from)] : [])));

/** Every power strip and battery backup its power comes through, nearest first. */
export function powerThrough(site: Site, id: string): string[] {
  const { device } = lookup(site);
  const through = new Set([id]);
  // It grows while it is being read, so this goes all the way back to the wall.
  for (const at of through) for (const { from } of device.has(at) ? feedsOf(site, device.get(at)!) : []) if (from?.type === 'port') through.add(from.deviceId);
  through.delete(id);
  return [...through];
}

/** Takes the power away from a device or a lead, and from everything that has no other supply left. */
function powerDown(site: Site, without: { deviceId?: string; cableId?: string }) {
  const l = lookup(site);
  const off = new Set(without.deviceId ? [without.deviceId] : []);
  const onBattery = new Set<string>();
  /** Something with two supplies only goes off once both have. One that nobody has written down may well be keeping it going. */
  const isDead = (d: Device, gone: Set<string>): boolean => {
    const feeds = feedsOf(site, d);
    return feeds.length > 0 && feeds.every((f) => f.from && (f.cableId === without.cableId || (f.from.type === 'port' && gone.has(f.from.deviceId))));
  };
  const loses = (id: string, gone: Set<string>): void => {
    const d = l.device.get(id);
    if (d && !gone.has(id) && isDead(d, gone)) (d.kind === 'ups' && gone === off ? onBattery : gone).add(id);
  };
  const first = without.cableId ? poweredBy(site, { cableId: without.cableId }) : [];
  for (const id of first) loses(id, off);
  // These sets grow while they are being read, so this goes on until there is nothing further along.
  for (const deviceId of off) for (const id of poweredBy(site, { deviceId })) loses(id, off);
  return { off, onBattery, first, loses };
}

/** Everything that goes off as soon as this device does, nearest first. */
export const offWithout = (site: Site, deviceId: string): string[] => [...powerDown(site, { deviceId }).off].filter((id) => id !== deviceId);

export type Loss = {
  /** Devices with no power left, nearest first. */
  off: string[];
  /** Battery backups that have lost their own power and carry on for a while. */
  onBattery: string[];
  /** What goes off once those are flat. */
  later: string[];
  /** Devices that still have power, and no way to the internet any more. */
  cut: string[];
  /** Loses one of its supplies and has another. `from` is null when nobody has written down where that one comes from. */
  stays: { id: string; from: CableEnd | null } | null;
};
export const NO_LOSS: Loss = { off: [], onBattery: [], later: [], cut: [], stays: null };

/** What is lost when this device stops, or this cable comes out. The device itself isn't counted. */
export function lossWithout(site: Site, without: { deviceId?: string; cableId?: string }): Loss {
  const l = lookup(site);
  const { off, onBattery, first, loses } = powerDown(site, without);
  const flat = new Set([...off, ...onBattery]);
  for (const deviceId of flat) for (const id of poweredBy(site, { deviceId })) loses(id, flat);

  const still = first.find((id) => !flat.has(id));
  const others = still ? feedsOf(site, l.device.get(still)!).filter((f) => f.cableId !== without.cableId) : [];
  return {
    off: [...off].filter((id) => id !== without.deviceId), onBattery: [...onBattery], later: [...flat].filter((id) => !off.has(id) && !onBattery.has(id)),
    cut: cutOff(site, { gone: off, cableId: without.cableId }),
    stays: still && others.length ? { id: still, from: others.find((f) => f.from)?.from ?? null } : null,
  };
}

const nameOf = (site: Site, id: string): string => lookup(site).device.get(id)?.name ?? 'one thing';

/** 'one thing loses power', '7 other things lose the internet'. */
export const lose = (n: number, what: 'power' | 'the internet', thing = 'thing'): string => `${n === 1 ? `one ${thing} loses` : `${count(n, thing)} lose`} ${what}`;

/** '7 things lose power and 33 more lose the internet', or '' when nothing does. */
export function lossWords({ off, cut }: Pick<Loss, 'off' | 'cut'>, thing = 'thing'): string {
  if (!off.length || !cut.length) return off.length ? lose(off.length, 'power', thing) : cut.length ? lose(cut.length, 'the internet', thing) : '';
  return `${lose(off.length, 'power', thing)} and ${cut.length === 1 ? 'one more loses' : `${cut.length} more lose`} the internet`;
}

/** 'Battery backup runs on its battery'. */
export const batteryWords = (site: Site, ids: string[]): string => `${listOf(ids.map((id) => nameOf(site, id)))} ${ids.length === 1 ? 'runs on its battery' : 'run on their batteries'}`;

/** About gear with more than one supply. It never promises anything: a supply that is written down can still be switched off. */
export function staysWords(site: Site, { id, from }: NonNullable<Loss['stays']>): string {
  const name = nameOf(site, id);
  if (!from) return `Pull it out and ${name} may lose power. Nobody has written down where its other power socket goes.`;
  return `${name} has another supply, from ${describeEnd(site, from)}, so it should stay on without this one.`;
}
