// The numbers on a site's card in the list of sites.
import { deviceLive, suggestions } from './live.ts';
import type { Site, SiteCard, SiteLive } from './schema.ts';

const cards = new WeakMap<Site, { live: SiteLive; card: SiteCard }>();

/** Remembered until the site or its network changes, because comparing the two takes real work. */
export function siteCard(site: Site, live: SiteLive): SiteCard {
  const had = cards.get(site);
  if (had?.live === live) return had.card;
  const uses: SiteCard['uses'] = {};
  for (const d of site.devices) uses[d.templateId] = (uses[d.templateId] ?? 0) + 1;
  const card: SiteCard = {
    id: site.id, name: site.name, code: site.code, address: site.address, updatedAt: site.updatedAt,
    racks: site.racks.length, devices: site.devices.length, cables: site.cables.length,
    toCheck: suggestions(site, live).filter((s) => s.kind !== 'quiet').length,
    quiet: site.devices.filter((d) => d.watch && deviceLive(site, live, d.id).state === 'quiet').length,
    lastScanAt: live.lastScan?.finishedAt ?? null, uses,
  };
  cards.set(site, { live, card });
  return card;
}
