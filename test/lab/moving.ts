// Carries the Farend computer from place to place with a helper on it: the real one, telling a pretend Farend on this computer.
// It should look at its own network whatever has changed there, and leave everybody else's alone.
//   node test/lab/run.ts moving
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listNetworks, runScan } from '../../discovery/index.ts';
import { placeNow } from '../../discovery/place.ts';
import { runHelper } from '../../probe/helper.ts';
import type { ScanReport } from '../../shared/schema.ts';
import { Checks } from './check.ts';

const ADAPTERS = ['eth0', 'eth1', 'wlan0', 'wlan1'];
const ip = (...args: string[]): void => { execFileSync('ip', args, { stdio: 'ignore' }); };
/** Puts one adapter to work and takes the others off the network. */
function goTo(adapter: string, router = ''): void {
  for (const a of ADAPTERS) ip('link', 'set', a, a === adapter ? 'up' : 'down');
  if (router) ip('route', 'replace', 'default', 'via', router, 'dev', adapter);
}
const sent = (): number => ADAPTERS.reduce((n, a) => n + Number(readFileSync(`/sys/class/net/${a}/statistics/tx_packets`, 'utf8')), 0);

const folder = mkdtempSync(join(tmpdir(), 'farend-moving-'));
let report: ScanReport | null = null;
const farend = createServer((q, r) => {
  let text = '';
  q.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => { report = JSON.parse(text) as ScanReport; r.end('{"ok":true}'); });
});
await new Promise<void>((ok) => { farend.listen(0, '127.0.0.1', ok); });
const args = ['--server', `http://127.0.0.1:${(farend.address() as AddressInfo).port}`, '--token', `far_${'x'.repeat(43)}`, '--once'];

/** Starts the helper from nothing, as after a restart. Gives back which addresses it told Farend about, how much it sent to find out, and its last words. */
async function start(): Promise<{ told: string[]; packets: number; said: string }> {
  report = null;
  let said = '';
  const say = (line: string): void => { said = line; };
  const before = sent();
  await runHelper(args, {}, { scanner: { runScan, listNetworks, placeNow }, say, log: say, signal: new AbortController().signal, retries: [], folder });
  return { told: (report as ScanReport | null)?.hosts.flatMap((h) => h.ips) ?? [], packets: sent() - before, said };
}

const t = new Checks();
const looksAt = async (what: string, address: string): Promise<number> => {
  const { told, packets, said } = await start();
  t.ok(what, told.includes(address), said);
  return packets;
};
goTo('eth0', '10.20.0.1');
const scan = await looksAt('It looks at the shop it is started in', '10.20.0.20');
for (const [where, adapter, router] of [['a cafe with the same addresses', 'wlan0', '10.20.0.1'], ['a hotel with others', 'wlan1', '10.77.0.1']]) {
  goTo(adapter, router);
  const { told, packets, said } = await start();
  t.ok(`It tells nobody about ${where}`, !told.length && said.startsWith('This computer isn’t on the network this helper looks after'), `${said} It told Farend about ${told.join(', ') || 'nothing'}`);
  t.ok(`It doesn’t scan ${where}`, packets * 4 < scan, `it sent ${packets} packets, and ${scan} to scan the shop`);
}
goTo('');
t.ok('It waits while there is no network', (await start()).said.startsWith('This computer isn’t on a network'));
goTo('eth1', '10.30.0.1');
await looksAt('It still knows the shop after a new router has given everything other addresses', '10.30.0.20');

farend.close();
rmSync(folder, { recursive: true, force: true });
for (const l of t.failed) console.log(`  FAIL  ${l.what}: ${l.detail}`);
console.log(`  ${t.lines.length - t.failed.length} of ${t.lines.length} checks passed`);
process.exit(t.failed.length ? 1 : 0);
