// The first thing someone sees after starting Farend: where to open it, and how to let other devices in.
import { reachable } from './addresses.ts';
import type { Config } from './config.ts';
import { dateOf, listCopies } from './copies.ts';
import { isLocalName } from './ip.ts';

export function hello(o: { addresses: string[]; setupCode: string | null; dataDir: string; host: string; trustProxy?: Config['trustProxy'] }): string {
  const others = reachable(o.addresses);
  const here = o.addresses.filter((a) => !others.includes(a));
  const lines = ['', 'Farend is running.', ''];
  for (const a of here) lines.push(`  On this computer:  ${a}`);
  for (const a of others) lines.push(`  On other devices:  ${a}`);
  lines.push('');
  if (o.setupCode) lines.push(`  It hasn’t been set up yet. Open it to make the first account. If it asks for a code, the code is ${o.setupCode}`, '');
  const [copy] = o.setupCode ? listCopies(o.dataDir) : [];
  if (copy) lines.push(`  There are copies of a database here, the newest from ${dateOf(copy.name)}. If your sites should be here, don’t set it up again: stop Farend, then start it once with --restore.`, '');
  if (isLocalName(o.host) && o.trustProxy) lines.push('  Other devices open it through the web server in front of it.', '');
  else if (isLocalName(o.host)) lines.push('  Only this computer can open it for now. To let phones and other computers in, start it with FAREND_HOST=0.0.0.0', '');
  else if (!others.length) lines.push('  Other devices can open it too, at this computer’s own address on your network.', '');
  lines.push(`  Everything it knows is kept in ${o.dataDir}`, '  To stop it, press Ctrl and C.', '');
  return lines.join('\n');
}
