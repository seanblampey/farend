// How the racks were being looked at when somebody went on to something else, so that going back brings that back as well. Without it the camera
// would fly right up to whatever they go back to.
import type { Target } from '../../../shared/live.ts';
import { asksNow, targetToText } from '../../app/where.ts';
import type { View3D } from '../../three/types.ts';
import { onReturn } from '../../ui/index.ts';

/** Where the camera was sent last, and the one rack that was showing, or null for all of them. */
export type Look = { view: View3D; rackId: string | null };

/** Longer than the racks take to open again after somebody has gone back to them. */
const PATIENCE = 3000;

export function keepLooks({ now, here }: { now: () => number; here: () => string }) {
  const looks = new Map<string, Look>();
  /** The address somebody has just gone back to, and what it names. Nothing at all is something to go back to as well. */
  let back = { place: '', to: '', until: 0 };
  const isBack = (): boolean => now() < back.until && here() === back.place;
  const find = (siteId: string): Look | null => looks.get(`${siteId} ${back.to}`) ?? null;
  return {
    returning(to: string): void { back = { place: here(), to, until: now() + PATIENCE }; },
    left(siteId: string, t: Target | null, look: Look): void { looks.set(`${siteId} ${t ? targetToText(t) : ''}`, look); },
    /** How this was being looked at, if somebody has just gone back to it. */
    again: (siteId: string, t: Target | null): Look | null => (isBack() && back.to === (t ? targetToText(t) : '') ? find(siteId) : null),
    /** The same for a page that is only just opening, and doesn't know yet what is selected. */
    first: (siteId: string): Look | null => (isBack() ? find(siteId) : null),
  };
}

export const looks = keepLooks({ now: () => performance.now(), here: () => location.href });
onReturn(() => looks.returning(asksNow().get('at') ?? ''));
