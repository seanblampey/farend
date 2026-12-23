// The details of one device while someone is typing them.
import { makeDevice } from '../../../../shared/make.ts';
import type { Device, DeviceKind, Template } from '../../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../../shared/words.ts';
import { readIp, readLink, readMac, readName, type Read } from './checks.ts';

const FIELDS = ['name', 'kind', 'ip', 'mac', 'hostname', 'link', 'serial', 'firmware', 'asset', 'notes', 'watch'] as const satisfies (keyof Device)[];
export type Draft = Pick<Device, (typeof FIELDS)[number]>;
/** What is wrong, by field. */
export type Slips = Partial<Record<keyof Draft | 'place' | 'equipment', string>>;

export const draftOf = (d: Device): Draft => Object.fromEntries(FIELDS.map((k) => [k, d[k]])) as Draft;

const NO_ADDRESS = new Set<DeviceKind>(['patch-panel', 'cable-manager', 'shelf', 'blank']);
/** Whether an address and a MAC make sense for it. Phones and laptops may have no sockets but still have both. */
export const onNetwork = (kind: DeviceKind, t: Template): boolean =>
  !NO_ADDRESS.has(kind) && (kind !== 'pdu' || t.groups.some((g) => g.kind === 'rj45'));

/** Gear that should be on day and night is watched from the start. */
export const watchFrom = (kind: DeviceKind, t: Template): boolean => DEVICE_KINDS[kind].steady && onNetwork(kind, t);

export const newDraft = (t: Template): Draft =>
  ({ ...draftOf(makeDevice({ name: '', kind: t.kind, templateId: t.id, place: { type: 'room', roomId: null, spot: '' } })), watch: watchFrom(t.kind, t) });

const READERS: Partial<Record<keyof Draft, (text: string) => Read>> = { name: readName, ip: readIp, mac: readMac, link: readLink };

/** Tidies one field when someone leaves it. */
export function readField<K extends keyof Draft>(key: K, value: Draft[K]): { value: Draft[K]; error?: string } {
  const read = READERS[key]?.(String(value));
  if (read) return { value: read.value as Draft[K], error: read.error ?? undefined };
  return { value: typeof value === 'string' && key !== 'notes' ? value.trim() as Draft[K] : value };
}

export function readDraft(d: Draft): { values: Draft; slips: Slips } {
  const values = { ...d };
  const slips: Slips = {};
  const read = <K extends keyof Draft>(key: K): void => {
    const { value, error } = readField(key, d[key]);
    values[key] = value;
    if (error) slips[key] = error;
  };
  for (const key of FIELDS) read(key);
  return { values, slips };
}
