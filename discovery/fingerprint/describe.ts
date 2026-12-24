// Puts together everything we learned about one device: the best name, who made it, what it offers and what it is.
import { findModel } from '../../shared/library/index.ts';
import type { DeviceKind, Host, Service } from '../../shared/schema.ts';
import { makeHost } from '../hosts.ts';
import { isPrivateMac } from '../net/mac.ts';
import { bestName } from '../names/choose.ts';
import type { Clue } from '../names/clues.ts';
import { clean } from '../names/text.ts';
import { IS_WAY_OUT, decideKind } from './kinds.ts';
import { modelInTitle, nameInTitle } from './titles.ts';

export type Facts = {
  mac: string;
  ips: string[];
  rtt: number | null;
  /** Who the registry says made its network adapter. */
  maker: string;
  gateway: boolean;
  shared: string;
  self: boolean;
  /** This computer's own name, when it is this computer. */
  machine: string;
  /** The host key of the access point it is on, or ''. */
  wifiVia: string;
  /** What switches and consoles say about it, and what kind of thing they say it is if they say. */
  told: { kind: DeviceKind | null; because: string }[];
  online: boolean;
  clues: Clue[];
};

/** They make the network part inside other people's products, so the product's own word is better. */
const PARTS = /^(Espressif|Murata|AzureWave|Lite-On|Foxconn|Intel|Realtek|Texas Instruments|Silicon Labs|Broadcom|Qualcomm|Ampak.*|Tuya|Universal Global.*|Quectel|Bouffalo.*|Beken.*|Hui Zhou Gaoshengda.*|Gaoshengda.*|Alpsalpine|Quanta.*|Compal.*|Wistron.*|Pegatron|Askey.*|Sercomm|Arcadyan|Gemtek.*|Cloud Network.*|LCFC.*|Fn-link.*|AltoBeam)$/i;

/** Which source knows a product's model best. */
const KNOWS_MODEL = ['unifi', 'snmp', 'ubnt', 'mndp', 'lldp', 'upnp', 'mdns', 'wsd', 'netbios', 'web', 'cert', 'dns'];
const byTrust = (clues: Clue[]): Clue[] => [...clues].sort((a, b) => KNOWS_MODEL.indexOf(a.source) - KNOWS_MODEL.indexOf(b.source));

/** Without the maker in front: people read 'Brother HL-L2350DW', not 'Brother Brother HL-L2350DW'. */
export function withoutMaker(model: string, maker: string): string {
  const rest = maker && model.toLowerCase().startsWith(`${maker.toLowerCase()} `) ? model.slice(maker.length + 1).trim() : model;
  return rest || model;
}

/** Who made it, which model it is, and every name it goes by. `registry` is who made its network adapter. */
export function identify(clues: Clue[], registry: string): Pick<Host, 'maker' | 'model' | 'names'> {
  const sorted = byTrust(clues);
  // A console looks makers up in the same registry as we do, so for other people's products its word adds nothing to ours.
  const own = sorted.filter((c) => c.maker && (c.source !== 'unifi' || c.maker === 'Ubiquiti')).map((c) => c.maker);
  const said = own.find((m) => !PARTS.test(m)) ?? own[0] ?? '';
  const maker = said && (!registry || PARTS.test(registry)) ? said : registry || (sorted.find((c) => c.maker)?.maker ?? '');
  const pages = sorted.filter((c) => c.source === 'web');
  const model = withoutMaker(sorted.find((c) => c.model)?.model ?? '', maker) || pages.flatMap((c) => [c.name, ...c.said]).map((t) => modelInTitle(t, maker)).find(Boolean) || '';
  const names = sorted.map((c) => ({ source: c.source, name: c.source === 'web' ? nameInTitle(c.name, maker, model) : c.name })).filter((n) => n.name);
  return { maker, model, names };
}

function mergeServices(clues: Clue[]): Service[] {
  const doors = new Map<string, Service>();
  for (const s of clues.flatMap((c) => c.services)) {
    const key = `${s.proto} ${s.port}`;
    const had = doors.get(key);
    // What we saw behind the door ourselves says more than an announcement about it.
    if (!had || (!had.detail && s.detail)) doors.set(key, { ...s, name: clean(s.name, 80), detail: clean(s.detail, 300) });
  }
  return [...doors.values()].sort((a, b) => a.port - b.port).slice(0, 64);
}

export function describe(f: Facts, at: string): Host {
  const clues = byTrust(f.clues);
  const pick = (what: (c: Clue) => string): string => { for (const c of clues) { const v = what(c); if (v) return v; } return ''; };

  const { names: heard, ...made } = identify(clues, f.maker);
  const [maker, model] = [clean(made.maker, 120), clean(made.model, 160)];
  const names = [...new Map([...(f.machine ? [{ source: 'dns' as const, name: f.machine }] : []), ...heard].map((n) => [`${n.source} ${n.name.toLowerCase()}`, n])).values()].slice(0, 32);
  const name = clean(f.machine ? f.machine.split('.')[0] : bestName(names, model), 160);

  const verdict = decideKind({
    maker, model, known: model ? findModel(maker, model)?.kind ?? null : null, names: names.filter((n) => n.source !== 'web' && n.source !== 'cert').map((n) => n.name),
    said: [...new Set(clues.flatMap((c) => [...c.said, c.system, c.source === 'web' ? c.name : '']))].filter(Boolean),
    offers: [...new Set(clues.flatMap((c) => c.offers))],
    ports: clues.filter((c) => c.source === 'web').flatMap((c) => c.services.map((s) => s.port)),
    gateway: f.gateway, shared: f.shared, privateMac: isPrivateMac(f.mac), wifi: f.wifiVia !== '', self: f.self,
    told: f.told.flatMap(({ kind, because }) => (kind ? [{ kind, because }] : [])),
  });
  // Not proof of what it is, but worth knowing: 'sbc-core hears it on port 14'.
  const also = [...(f.gateway ? [IS_WAY_OUT] : []), ...f.told.filter((t) => !t.kind && t.because).map((t) => clean(t.because, 200))];
  const because = [...new Set([...verdict.because, ...also])].slice(0, 12);

  return makeHost({
    mac: f.mac, ips: f.ips.slice(0, 64), name, names,
    maker, model, system: clean(pick((c) => c.system), 200),
    ...verdict, because, services: mergeServices(clues.filter((c) => c.source === 'web').concat(clues)),
    link: pick((c) => (c.source === 'web' ? c.link : '')) || pick((c) => c.link),
    online: f.online, rtt: f.rtt, privateMac: isPrivateMac(f.mac), wifiVia: f.wifiVia,
  }, at);
}

/** 'Printer' to 'printer', for the middle of a sentence. 'Wi-Fi access point' and 'TV or streamer' stay as they are. */
const midSentence = (words: string): string => (/^[A-Z][a-z]+(?![\w-])/.test(words) ? words[0].toLowerCase() + words.slice(1) : words);

/** What to call a device before, or without, a proper name: 'Brother printer', '10.20.0.5'. */
export function labelFor(host: Host, words: (kind: DeviceKind) => string): string {
  if (host.name) return host.name;
  const what = host.model || (host.kind === 'other' ? '' : words(host.kind));
  const text = [host.maker, host.maker && !host.model ? midSentence(what) : what].filter(Boolean).join(' ');
  return text ? `${text}, ${host.ips[0] ?? host.mac}` : host.ips[0] ?? host.mac;
}
