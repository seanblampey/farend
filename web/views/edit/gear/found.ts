// Starts a record from something found on the network, so people confirm rather than type.
import { findModel, standIn } from '../../../../shared/library/index.ts';
import type { Suggestion } from '../../../../shared/live.ts';
import { isNetwork } from '../../../../shared/live/equipment.ts';
import { hostTitle, hostnameOf, linkOf, mainIp, modelWords } from '../../../../shared/live/names.ts';
import { isUnreal } from '../../../../shared/live/port-names.ts';
import { portsOf } from '../../../../shared/lookup.ts';
import { tidyMac } from '../../../../shared/make.ts';
import type { Cable, Device, Host, SiteLive, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../../shared/words.ts';

export type Found = {
  host: Host;
  template: Template;
  /** Whether that is the right drawing, in a sentence for beside it. */
  about: string;
  /** The name it goes by, or '' when it hasn't got one and a suggestion would be better. */
  name: string;
  fields: Pick<Device, 'kind' | 'ip' | 'mac' | 'hostname' | 'serial' | 'firmware' | 'link'>;
};

const cut = (s: string): string => s.trim().slice(0, 160).trim();

export function readFound(live: SiteLive, hostKey: string): Found | null {
  const host = live.hosts.find((h) => h.key === hostKey);
  if (!host) return null;
  const view = live.switches.find((v) => v.hostKey === hostKey);
  const [maker, model] = [(view?.maker || host.maker).trim(), (view?.model || host.model).trim()];
  const match = (model && findModel(maker, model)) || (host.model && findModel(host.maker, host.model)) || null;
  const title = hostTitle(host);
  return {
    host,
    template: match ?? standIn(host.kind, view?.ports.filter((p) => isNetwork(p.kind) && !isUnreal(p.name)).length),
    about: aboutWords(maker, model, !!match),
    // 'Printer at 10.20.0.70' describes it, but it isn't a name.
    name: title.startsWith(`${DEVICE_KINDS[host.kind].one} `) && /\d/.test(title) || title === [host.maker, host.model].filter(Boolean).join(' ') ? '' : title,
    fields: {
      kind: match?.kind ?? host.kind, ip: mainIp(host), mac: tidyMac(host.mac), hostname: cut(hostnameOf(host)),
      serial: cut(view?.serial ?? ''), firmware: cut(view?.firmware ?? ''), link: linkOf(host),
    },
  };
}

function aboutWords(maker: string, model: string, known: boolean): string {
  const says = modelWords(maker, model);
  if (says) return known ? `It calls itself ${says}, and this is that model.` : `It calls itself ${says}. That one isn’t in the list, so it is drawn as something similar.`;
  return maker ? `It is made by ${maker}, but it didn’t say which model. If you know, choose it.` : 'It didn’t say which model it is. If you know, choose it.';
}

/** The cable a switch has proved, if the network page would have added one with this device. Plugged into the device being made here instead. */
export function provenCable(list: Suggestion[], hostKey: string, deviceId: string, t: Template): Cable | null {
  const s = list.find((x) => x.kind === 'new-device' && x.about.type === 'host' && x.about.key === hostKey);
  const theirs = s?.ops.find((o) => o.op === 'device.add')?.device.id;
  const cable = s?.ops.find((o) => o.op === 'cable.add')?.cable;
  if (!cable || !theirs) return null;
  const have = portsOf(t);
  const move = (e: Cable['a']): Cable['a'] => (e.type === 'port' && e.deviceId === theirs ? { ...e, deviceId } : e);
  const ends = [move(cable.a), move(cable.b)] as const;
  // Someone may have chosen different equipment, without that socket.
  if (ends.some((e) => e.type === 'port' && e.deviceId === deviceId && !have.has(e.portId))) return null;
  return { ...cable, a: ends[0], b: ends[1] };
}
