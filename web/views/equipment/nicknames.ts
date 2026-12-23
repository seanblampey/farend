// What gear gets called when it isn't what is printed on the box, so a search finds it by either.
import type { DeviceKind, PortKind, Template } from '../../../shared/schema.ts';
import { dataGroups } from './glance.ts';

/** What people type against what Farend calls it. */
const KINDS: Partial<Record<DeviceKind, string>> = {
  'access-point': 'ap wap wifi wireless', ups: 'ups', pdu: 'pdu powerboard board', storage: 'nas', recorder: 'nvr dvr cctv', modem: 'modem nbn ntd ont', camera: 'cctv ip',
  phone: 'voip ip sip handset telephone', computer: 'pc desktop mini nuc', laptop: 'notebook', printer: 'copier scanner', tv: 'television telly display signage', till: 'pos eftpos register', door: 'intercom doorbell',
  firewall: 'gateway', router: 'gateway', iot: 'smart', 'cable-manager': 'management organiser brush', blank: 'blanking plate filler',
};
const FORMS: Record<Template['form'], string> = { rack: 'rack rackmount mount mounted', desktop: 'desktop shelf', wall: 'wall mount mounted', ceiling: 'ceiling mount mounted' };

/** What its sockets make it. */
function sockets(t: Template): string {
  const has = (...kinds: PortKind[]) => t.groups.some((g) => kinds.includes(g.kind));
  return [
    dataGroups(t).length > 0 && 'network ethernet lan',
    has('sfp', 'qsfp', 'fiber') && 'fibre optic',
    t.kind === 'patch-panel' && has('rj45') && 'keystone cat5 cat5e cat6 cat6a', // one panel stands for every grade of cable
  ].filter(Boolean).join(' ');
}

/** Names the makers use themselves for a whole range. A router's Wi-Fi is written as one word, so 'wifi' puts access points first. */
const RANGES: [maker: string, model: RegExp, names: string][] = [
  ['Ubiquiti', /^/, 'unifi ubnt'],
  ['Ubiquiti', /^UDM/, 'dream machine'],
  ['Ubiquiti', /^UDR/, 'dream router'],
  ['Ubiquiti', /^UCG/, 'cloud gateway'],
  ['Ubiquiti', /^UCK/, 'cloud key cloudkey'],
  ['Ubiquiti', /^UX(?!G)/, 'express'],
  ['Ubiquiti', /^EFG/, 'enterprise fortress gateway'],
  ['Ubiquiti', /^U6/, 'wifi6'],
  ['Ubiquiti', /^U6-Enterprise/, 'wifi6e'],
  ['Ubiquiti', /^U7/, 'wifi7'],
  ['Ubiquiti', /^(?:UDM$|UDR|UX(?!G))/, 'wifirouter wirelessrouter'],
  ['Ubiquiti', /^(?:UDR|UX)$/, 'wifi6router'],
  ['Ubiquiti', /^(?:UDR|UX)7$/, 'wifi7router'],
  ['Cisco', /^C(?:12|13|92|93|94|95)/, 'catalyst'],
  ['Cisco', /^CBS/, 'business'],
  ['TP-Link', /^(?:SG|ER)\d/, 'omada'],
  ['MikroTik', /^(?:RB|hEX)/, 'routerboard'],
  ['Dell', /^N\d/, 'powerswitch'],
  ['', /^4G/, 'lte mobile'],
  ['', /^Router$/, 'wifirouter wirelessrouter'],
  ['', /^Cable modem/, 'hfc'],
  ['', /^Fibre box/, 'fttp'],
  ['nbn', /^Fibre/, 'fttp'],
];

export const nicknames = (t: Template): string => [KINDS[t.kind], FORMS[t.form], sockets(t), ...RANGES.filter(([maker, model]) => maker === t.maker && model.test(t.model)).map(([, , names]) => names)].filter(Boolean).join(' ');
