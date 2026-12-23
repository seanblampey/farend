// What a port is doing right now, as far as any switch can tell us.
import type { PortInfo } from '../faceplate.ts';
import { endKey, isPanel, lookup, templateOf } from '../lookup.ts';
import type { Device, Site, SiteLive, SwitchPort } from '../schema.ts';
import { followFrom } from '../trace.ts';
import { networkPorts, twinsOf } from './equipment.ts';
import { matchHosts } from './match.ts';
import { linksOn, seenThrough } from './network.ts';
import { farSpeed, landsOn, portSpeed, recordedFarEnd, whereSeen, type Socket } from './paths.ts';
import { remember } from './remember.ts';
import { answeringSwitches, type KnownSwitch } from './switches.ts';
import type { PortLive } from './types.ts';

const NOBODY_KNOWS: PortLive = { state: 'unknown', slow: false, powering: false, port: null, seen: [], link: null };

type OnSwitch = { sw: KnownSwitch; portId: string; port: SwitchPort };

function onSwitch(site: Site, live: SiteLive, at: Socket): OnSwitch | null {
  const sw = answeringSwitches(site, live).get(at.deviceId);
  const port = sw?.ports.get(at.portId);
  return sw && port ? { sw, port, portId: at.portId } : null;
}

/** Everything that is not a switch only knows what the switch on the other end of its cable says. */
function throughCable(site: Site, live: SiteLive, at: Socket): OnSwitch | null {
  if (isPanel(lookup(site).device.get(at.deviceId))) {
    const ends = (['front', 'back'] as const).flatMap((side) => {
      const { end } = followFrom(site, { ...at, side });
      return (end.type === 'port' && onSwitch(site, live, end)) || [];
    });
    return ends.find((e) => e.port.up) ?? ends[0] ?? null;
  }
  const far = recordedFarEnd(site, at);
  const recorded = far && onSwitch(site, live, far);
  const host = matchHosts(site, live).host.get(at.deviceId);
  if (!host || (recorded && seenThrough(live, recorded.sw.view, recorded.port).includes(host))) return recorded;
  // It is not where the record has it. If a switch has it on another port, that is the one to report.
  const elsewhere = (whereSeen(site, live).get(host.key) ?? []).filter((w) => w.portId !== null && landsOn(site, live, at.deviceId, w) === at.portId);
  return elsewhere.length === 1 ? { ...elsewhere[0], portId: elsewhere[0].portId as string } : recorded;
}

function isSlow(site: Site, live: SiteLive, { sw, portId, port }: OnSwitch): boolean {
  if (!port.up || !port.speed) return false;
  const best = Math.min(portSpeed(site, live, { deviceId: sw.deviceId, portId }) ?? Infinity, farSpeed(site, live, sw, portId, port) ?? Infinity);
  return best !== Infinity && port.speed < best;
}

function lookAt(site: Site, live: SiteLive, at: Socket): PortLive {
  const { device } = lookup(site);
  const isOff = (s: Socket): boolean => device.get(s.deviceId)?.ports[s.portId]?.off === true;
  const own = onSwitch(site, live, at);
  const from = own ?? throughCable(site, live, at);
  if (!from) return isOff(at) ? { ...NOBODY_KNOWS, state: 'off' } : NOBODY_KNOWS;
  const { sw, port } = from;
  const isOnPurpose = !port.enabled || isOff(at) || isOff({ deviceId: sw.deviceId, portId: from.portId });
  return {
    state: port.up ? 'up' : isOnPurpose ? 'off' : 'down',
    slow: isSlow(site, live, from),
    // The switch and the panel jack pass power along. The device on the end only takes it.
    powering: (own !== null || isPanel(device.get(at.deviceId))) && (port.watts ?? 0) > 0,
    port, seen: seenThrough(live, sw.view, port), link: linksOn(live, sw.view, port)[0] ?? null,
  };
}

const answers = remember(() => new Map<string, PortLive>());

/** What any port in the record is doing right now. */
export function portLive(site: Site, live: SiteLive, deviceId: string, portId: string): PortLive {
  const known = answers(site, live);
  const key = endKey(deviceId, portId);
  let hit = known.get(key);
  if (!hit) known.set(key, (hit = lookAt(site, live, { deviceId, portId })));
  return hit;
}

/** Everyday ports somebody could use right now: no cable in the record, nothing linked, and not turned off. Plug-in ones only count on gear that has no others. */
export function freePorts(site: Site, live: SiteLive, d: Device): PortInfo[] {
  const { cableAt } = lookup(site);
  const t = templateOf(site, d);
  const all = networkPorts(t);
  const copper = all.filter((p) => p.kind === 'rj45');
  const isTaken = (portId: string | undefined): boolean => portId !== undefined && (cableAt.has(endKey(d.id, portId)) || ['up', 'off'].includes(portLive(site, live, d.id, portId).state));
  return (copper.length ? copper : all).filter((p) => !isTaken(p.id) && !isTaken(twinsOf(t).get(p.id)));
}
