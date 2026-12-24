// How a lead looks in the drawings that are made of plain boxes and lines, and what is in a socket.
import type { CSSProperties } from 'react';
import { paintOf } from '../../shared/words.ts';

/** The colour to draw the plug in, or null for an empty socket. A lead whose colour nobody has said is still a lead, so ask this rather than the cable itself. */
export const plugOf = (cable: { color: string | null } | null | undefined): string | null => (cable ? paintOf(cable.color) : null);

/** Rings round a lead of no known colour, or the plain one under them would pass for white or grey. The 3D picture has the same ones. */
const RINGS = 'repeating-linear-gradient(var(--way, to bottom), transparent 0 10px, rgb(16 23 26 / 0.42) 10px 13px)';
/** For `background: var(--rings, none) var(--c)`. A lead that is drawn from side to side sets --way to 'to right'. */
export const leadStyle = (color: string | null): CSSProperties => ({ '--c': paintOf(color), ...(color === null && { '--rings': RINGS }) }) as CSSProperties;
