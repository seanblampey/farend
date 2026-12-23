// All built-in equipment, and ways to find the right one. STUB: real models are being added.
import type { DeviceKind, Template } from '../schema.ts';
import { GENERIC } from './generic.ts';

export const LIBRARY: Template[] = [...GENERIC];

/** The best match for what a device calls itself, or null. Handles codes such as 'US-8-60W' and names with the maker in front. */
export function findModel(_maker: string, _model: string): Template | null { return null; }

/** Something sensible to draw when the exact model is unknown. `ports` is how many network ports it says it has. */
export function standIn(kind: DeviceKind, _ports = 0): Template {
  return GENERIC.find((t) => t.kind === kind) ?? (GENERIC.find((t) => t.id === 'gen-other') as Template);
}
