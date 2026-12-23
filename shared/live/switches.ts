// Which recorded switch is which switch on the network, and which of its ports is which.
import { portsOf } from '../faceplate.ts';
import { endKey, lookup, templateOf } from '../lookup.ts';
import type { Device, Host, Site, SiteLive, SwitchPort, SwitchView } from '../schema.ts';
import { twinsOf } from './equipment.ts';
import { matchHosts } from './match.ts';
import { networkOf } from './network.ts';
import { matchPorts } from './ports.ts';
import { remember } from './remember.ts';

export type KnownSwitch = {
  deviceId: string;
  host: Host;
  view: SwitchView;
  /** portId to what the switch says about that port. */
  ports: Map<string, SwitchPort>;
  /** SwitchPort.index to portId, for the ports that line up with a printed one. */
  portIds: Map<number, string>;
};

/** The record and the drawing settle what the switch often can't: which of two sockets sharing a port is in use, and which ports are plug-in ones. */
function asDrawn(site: Site, d: Device, view: SwitchView): Pick<KnownSwitch, 'view' | 'ports'> {
  const t = templateOf(site, d);
  const { cableAt } = lookup(site);
  const hasCable = (portId: string): boolean => cableAt.has(endKey(d.id, portId));
  const found = matchPorts(t, view);
  const inUse = (portId: string): string => {
    const twin = twinsOf(t).get(portId);
    return twin && !found.has(twin) && hasCable(twin) && !hasCable(portId) ? twin : portId;
  };
  const real = new Map<SwitchPort, SwitchPort>();
  const ports = new Map([...found].map(([portId, p]) => {
    const id = inUse(portId);
    const kind = portsOf(t).get(id)?.kind ?? p.kind;
    if (kind !== p.kind) real.set(p, { ...p, kind });
    return [id, real.get(p) ?? p];
  }));
  return { ports, view: real.size ? { ...view, ports: view.ports.map((p) => real.get(p) ?? p) } : view };
}

/** Every recorded device that has told us about its ports, by deviceId. Not only switches: many routers and firewalls do too. */
const allSwitches = remember((site: Site, live: SiteLive): Map<string, KnownSwitch> => {
  const known = new Map<string, KnownSwitch>();
  const { device } = matchHosts(site, live);
  const l = lookup(site);
  for (const told of live.switches) {
    const deviceId = device.get(told.hostKey);
    const d = deviceId && l.device.get(deviceId);
    const host = networkOf(live).host.get(told.hostKey);
    if (!d || !host) continue;
    const { view, ports } = asDrawn(site, d, told);
    const other = known.get(d.id);
    // The same switch can answer in two ways. Keep the fuller answer.
    if (other && other.ports.size >= ports.size) continue;
    known.set(d.id, { deviceId: d.id, host, view, ports, portIds: new Map([...ports].map(([portId, p]) => [p.index, portId])) });
  }
  return known;
});

/** Switches that are answering. What the others said last is out of date, so it proves nothing about now. */
export const answeringSwitches = remember((site: Site, live: SiteLive): Map<string, KnownSwitch> =>
  new Map([...allSwitches(site, live)].filter(([, sw]) => sw.host.online)));

/** What a recorded switch says about itself, when it has been asked. */
export const switchFor = (site: Site, live: SiteLive, deviceId: string): SwitchView | null => allSwitches(site, live).get(deviceId)?.view ?? null;
