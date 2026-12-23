// Things that answer SNMP but aren't where cables meet: printers, battery backups, storage, computers, cameras.
import type { DeviceKind } from '../../shared/schema.ts';
import { DEVICE_KINDS } from '../../shared/words.ts';
import { fromWords, makerOf } from './makers.ts';
import { makerPart, NATURE } from './oids.ts';
import type { Greeting, Nature } from './read.ts';
import { asText } from './values.ts';

export type Described = { maker: string; model: string; system: string; kind: DeviceKind | null; because: string };

/** 'Serial number SAMPLE-01' and the like, for the line that says what a device runs. */
export const systemWords = (runs: string, serial: string): string => [runs, serial && `serial number ${serial}`].filter(Boolean).join(', ').replace(/^s/, 'S').slice(0, 200);

export function describe({ about, objectId }: Greeting, nature: Nature): Described {
  const has = (oid: string): string => asText(nature.get(oid), 120);
  const maker = makerOf(objectId, about);
  const words = fromWords(about);
  const as = (kind: DeviceKind | null, more: Partial<Described> = {}): Described =>
    ({ maker, model: words.model, system: words.firmware && `Version ${words.firmware}`, kind, because: kind ? `It says it is a ${DEVICE_KINDS[kind].one.toLowerCase()}` : 'It answered when asked about itself', ...more });

  if (nature.has(NATURE.printerName) || nature.has(NATURE.printerSerial)) {
    return as('printer', { model: has(NATURE.hostModel) || has(NATURE.printerName) || words.model, system: systemWords('', has(NATURE.printerSerial)) });
  }
  if (nature.has(NATURE.upsModel) || nature.has(NATURE.apcModel)) {
    return as('ups', { maker: has(NATURE.upsMaker) || maker, model: has(NATURE.upsModel) || has(NATURE.apcModel), system: systemWords('', has(NATURE.apcSerial)) });
  }
  if (nature.has(NATURE.synologyModel)) return as('storage', { maker: 'Synology', model: has(NATURE.synologyModel), system: systemWords('', has(NATURE.synologySerial)), because: 'It says it is a network drive' });
  if (nature.has(NATURE.qnapModel)) return as('storage', { maker: 'QNAP', model: has(NATURE.qnapModel), system: '', because: 'It says it is a network drive' });

  const number = makerPart(objectId);
  if (/\bwindows\b/i.test(about) || number.startsWith('311.')) {
    const server = /^311\.1\.1\.3\.1\.[23]$/.test(number); // 1 is a workstation, 2 a server, 3 a domain controller
    return as(server ? 'server' : 'computer', { maker: '', model: '', system: server ? 'Windows Server' : 'Windows', because: server ? 'It says it runs Windows Server' : 'It says it runs Windows' });
  }
  if (/^vmware esxi/i.test(about)) return as('server', { model: '', system: `VMware ESXi ${words.firmware}`.trim(), because: 'It says it runs virtual machines' });
  if (/network camera|dome camera|\bip camera/i.test(about) || number.startsWith('39165.')) return as('camera');
  if (/^linux\b/i.test(about)) return as(null, { model: '', system: 'Linux' });
  return as(null);
}
