// Cables that link up slower than what is on both ends of them. It is nearly always a tired cable or a bent plug.
import { endKey, templateOf } from '../../lookup.ts';
import type { DeviceKind, SwitchPort } from '../../schema.ts';
import { followFrom } from '../../trace.ts';
import { count, speedText } from '../../words.ts';
import { farGear, portSpeed, speedOf } from '../paths.ts';
import { answeringSwitches, type KnownSwitch } from '../switches.ts';
import type { Suggestion } from '../types.ts';
import type { Facts } from './facts.ts';
import { findingId } from './ids.ts';
import { portWords, reasons, sentences } from './say.ts';

/** Plenty of these have a slower port than the everyday drawing we use for them, so the drawing alone proves nothing. */
const OFTEN_SLOW = new Set<DeviceKind>(['tv', 'printer', 'speaker', 'other']);
/** These drop to a slow link while they are asleep. */
const SLEEPS = new Set<DeviceKind>(['computer', 'laptop', 'mobile', 'tv', 'printer']);

export function slowFindings(f: Facts): Suggestion[] {
  const told = new Set<string>(); // the switches on both ends of a cable can report it
  return [...answeringSwitches(f.site, f.live).values()].flatMap((sw) => [...sw.ports].flatMap(([portId, port]) => {
    const found = slow(f, sw, portId, port);
    if (!found || told.has(found.cable)) return [];
    told.add(found.cable);
    return [found.suggestion];
  }));
}

function slow(f: Facts, sw: KnownSwitch, portId: string, port: SwitchPort): { cable: string; suggestion: Suggestion } | null {
  const at = { deviceId: sw.deviceId, portId };
  const most = portSpeed(f.site, f.live, at) ?? Infinity;
  if (!port.up || !port.speed || port.speed >= most) return null; // which settles nearly all of them
  const far = farGear(f.site, f.live, sw, portId, port);
  const best = Math.min(most, speedOf(f.site, f.live, far) ?? Infinity);
  if (far?.is !== 'recorded' || best === Infinity || port.speed >= best) return null;
  const { device } = far;
  const host = f.hostOf(device.id);
  if (host ? !host.online || f.isHidden(host) : SLEEPS.has(device.kind)) return null;
  const written = Math.max(0, ...followFrom(f.site, at).cables.map((id) => f.l.cable.get(id)?.speed ?? 0));
  const isOnRecord = written > port.speed;
  // A slower module in a fast socket is usually somebody's choice.
  if (!isOnRecord && (port.kind !== 'rj45' || (OFTEN_SLOW.has(device.kind) && !templateOf(f.site, device).maker))) return null;
  const here = portWords(f.site, at);
  const isTiredCable = port.kind === 'rj45' && port.speed <= 100 && best >= 1000;
  return {
    cable: [endKey(sw.deviceId, portId), far.portId ? endKey(device.id, far.portId) : device.id].sort().join('|'),
    suggestion: {
      id: findingId('slow-link', sw.deviceId, portId, device.id), kind: 'slow-link', title: `${device.name} is linked at only ${speedText(port.speed)}`,
      detail: sentences(
        `Both it and ${here} can do ${speedText(best)}.`,
        isTiredCable ? 'Usually that means one of the eight wires is not making contact. Try another lead first, then look at the plugs and the wall socket.'
          : port.kind === 'rj45' ? 'Usually that is a tired cable, or a setting on one end. Try another lead first.' : 'Check that the modules in both ends are the faster kind.',
      ),
      because: reasons(
        `${here} is linked at ${speedText(port.speed)}`, isOnRecord && `The record has this cable down as ${speedText(written)}`,
        port.errors ? `The switch has counted ${count(port.errors, 'error')} on that port` : '',
      ),
      confidence: isOnRecord || templateOf(f.site, device).maker ? 'certain' : 'likely', tone: 'look', ops: [], action: '', about: { type: 'port', ...at },
    },
  };
}
