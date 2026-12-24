// Names for things that had none when they were written down, now that the network has one for them.
import type { Device, Host } from '../../schema.ts';
import { hostTitle, isNameless, mainIp, modelWords, plainName } from '../names.ts';

export type BetterName = {
  /** What to call it in the record. */
  name: string;
  /** What it goes by on the network. '' when only its model is known, which is still better than nothing. */
  goesBy: string;
};

/** A model says more than a machine's own idea of a name, such as BRW0053. A name with a space in it can't be one of those, so somebody chose it. */
const isOnlyItsModel = (d: Device, h: Host): boolean =>
  /\s/.test(h.name.trim()) && d.name === modelWords(h.maker.trim(), h.model.trim()) && !plainName(h.name).includes(plainName(d.name));

/** By device id. Leaves out whatever somebody has named, and whatever the network doesn't know any better. */
export function betterNames(devices: Device[], hostOf: (deviceId: string) => Host | null): Map<string, BetterName> {
  const found = devices.flatMap((d) => {
    const h = hostOf(d.id);
    const title = h && (isNameless(d.name) || isOnlyItsModel(d, h)) ? hostTitle(h) : '';
    return h && title && !isNameless(title) ? [{ d, h, title }] : [];
  });
  if (!found.length) return new Map();
  const uses = new Map<string, number>();
  for (const name of [...found.map((x) => x.title), ...devices.map((d) => d.name)]) uses.set(name, (uses.get(name) ?? 0) + 1);
  return new Map(found.flatMap(({ d, h, title }): [string, BetterName][] => {
    // Two of the same name would be no help to anyone, so where it is stays part of it.
    const first = `${title.slice(0, 70).trim()} at `;
    if (d.name.startsWith(first)) return [];
    return [[d.id, { name: (uses.get(title) ?? 0) > 1 ? first + (mainIp(h) || h.mac) : title, goesBy: plainName(h.name) ? title : '' }]];
  }));
}
