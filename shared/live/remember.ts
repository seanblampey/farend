// Sites, live pictures and drawings are replaced, never changed in place, so an answer worked out for one stays right.
import type { Site, SiteLive } from '../schema.ts';

/** Works something out once for each thing it is asked about, then remembers it for as long as that is in use. */
export function once<K extends object, T>(work: (about: K) => T): (about: K) => T {
  const answers = new WeakMap<K, { is: T }>();
  return (about) => {
    let hit = answers.get(about);
    if (!hit) answers.set(about, (hit = { is: work(about) }));
    return hit.is;
  };
}

/** The same, for each pair of record and live picture. */
export function remember<T>(work: (site: Site, live: SiteLive) => T): (site: Site, live: SiteLive) => T {
  const forSite = once((site: Site) => once((live: SiteLive) => work(site, live)));
  return (site, live) => forSite(site)(live);
}
