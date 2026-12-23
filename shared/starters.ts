// Ready-made starting points for a new site. STUB: being built.
import { makeSite } from './make.ts';
import type { Starter } from './routes.ts';
import type { Site } from './schema.ts';

export const STARTERS: { id: Starter; name: string; about: string }[] = [
  { id: 'blank', name: 'Empty site', about: 'Start with nothing and add your own racks.' },
  { id: 'home', name: 'Home', about: 'A shelf with an internet box, a router, a small switch and Wi-Fi.' },
  { id: 'office', name: 'Small office', about: 'A wall cabinet with a patch panel, a PoE switch, a firewall and a battery backup.' },
  { id: 'sample', name: 'Sample brewery', about: 'The full sample site, to look around in.' },
];
export function starterSite(_starter: Starter, p: { name: string; code: string; address: string }): Site { return makeSite(p); }
