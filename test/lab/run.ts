// Tries the scanner on many kinds of real network, all sealed inside this computer.
//   node test/lab/run.ts                 every network that is safe to run beside other programs
//   node test/lab/run.ts brewery vlans   just these
//   node test/lab/run.ts --list          what there is
//   --show     print what the scan said as well
//   --keep DIR save each scan's report as JSON
//   --itself   check the lab rather than the scanner
//   --with X   run the program X on the Farend computer instead of one scan, with the network up around it
//
// Needs Linux with user namespaces, no admin rights. Nothing in here can reach a real network: every network is built inside
// a namespace that has no cable to the outside, and `assertSealed` checks that before anything is sent.
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { ScanReport } from '../../shared/schema.ts';
import { Checks, compare, type Outcome } from './check.ts';
import type { Net } from './networks.ts';
import type { Answer } from './scan.ts';
import type { Seen, Thing } from './things.ts';
import * as lab from './wires.ts';

const SELF = fileURLToPath(import.meta.url);
const NODE = [process.execPath, '--disable-warning=ExperimentalWarning'];
const NEVER_TCP = '102, 502, 1911, 4840, 9101-9107, 9600, 20000, 44818';

if (process.env.FAREND_LAB !== 'sealed') {
  const { status } = spawnSync('unshare', ['--user', '--map-root-user', '--net', '--mount', '--uts', '--pid', '--fork', '--kill-child', '--mount-proc', ...NODE, SELF, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, FAREND_LAB: 'sealed' } });
  process.exit(status ?? 1);
}

const { NETWORKS } = await import('./networks.ts');
const args = process.argv.slice(2);
const keep = args.includes('--keep') ? args[args.indexOf('--keep') + 1] : '';
const instead = args.includes('--with') ? args[args.indexOf('--with') + 1] : '';
const odd = args.find((a) => a.startsWith('--') && !['--list', '--show', '--keep', '--itself', '--with'].includes(a));
if (odd) { console.error(`No option called ${odd}. What there is to choose from is at the top of test/lab/run.ts.`); process.exit(2); }
const wanted = args.filter((a) => !a.startsWith('--') && a !== keep && a !== instead);
if (args.includes('--list')) {
  for (const n of NETWORKS) console.log(`${n.name.padEnd(16)} ${n.about}${n.ownKernel ? ' (needs a kernel of its own)' : ''}`);
  process.exit(0);
}
const unknown = wanted.filter((w) => !NETWORKS.some((n) => n.name === w));
if (unknown.length) { console.error(`No network called ${unknown.join(', ')}. Try --list.`); process.exit(2); }

const own = process.env.FAREND_LAB_OWN_KERNEL === '1';
lab.assertSealed();
spawnSync('hostname', ['sbc-vm1']);
lab.openLab();
const scratch = mkdtempSync(join(tmpdir(), 'farend-lab-'));
chmodSync(scratch, 0o777);
process.on('exit', () => rmSync(scratch, { recursive: true, force: true }));
if (keep) mkdirSync(keep, { recursive: true });

/** With a kernel of its own the lab is run by the real root, so programs that should be ordinary need an ordinary user. */
const [uid, gid] = (process.env.FAREND_LAB_USER ?? '').split(':');
/** Starts a program inside a box, as an ordinary user would have it: no special rights to the network. */
const inside = (box: string, program: string[], plain: boolean): ChildProcess =>
  spawn('ip', ['netns', 'exec', box, ...(plain ? ['setpriv', ...(uid ? ['--reuid', uid, '--regid', gid, '--clear-groups'] : []), '--no-new-privs', '--inh-caps=-all', '--bounding-set=-all'] : []), ...program], { stdio: ['pipe', 'pipe', 'inherit'] });

async function play(box: string, things: Thing[]): Promise<() => Promise<Seen>> {
  const file = join(scratch, `${box}.json`);
  writeFileSync(file, JSON.stringify(things));
  const child = inside(box, [...NODE, new URL('./play.ts', import.meta.url).pathname, file], false);
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  if ((await lines.next()).value !== 'ready') throw new Error(`The devices in ${box} did not start`);
  return async () => { child.stdin!.end(); const last = await lines.next(); return JSON.parse(last.value ?? '{}') as Seen; };
}

const reports = new Map<string, ScanReport>();
const set = (list: string[]): string => `{ ${list.join(', ')} }`;

async function run(net: Net): Promise<{ outcome: Outcome; checks: Checks } | boolean> {
  const stops: (() => Promise<Seen>)[] = [];
  // Every box shares the kernel's one table of neighbours. Leave the crowd's own entries out of what the scanner has to live with.
  if (own) for (const [k, v] of [[3, 1024], [2, 512]]) writeFileSync(`/proc/sys/net/ipv4/neigh/default/gc_thresh${k}`, String(v + net.crowds.reduce((n, c) => n + c.things.length, 0)));
  lab.addBox('me');
  if (net.me.mayPing !== false) lab.setting('me', 'net/ipv4/ping_group_range', uid ? '"0 2147483647"' : '"0 0"'); // most systems let everyone ping; a new network lets nobody
  for (const p of net.me.plugs) { const port = lab.plugIn('me', p); if (net.me.keptApart) lab.isolate(port); }
  for (const [name, address] of net.me.idle ?? []) lab.addDummy('me', name, address);
  for (const r of net.routers ?? []) {
    lab.addBox(r.name);
    for (const p of r.plugs) lab.plugIn(r.name, p);
    lab.setting(r.name, 'net/ipv4/ip_forward', 1);
    for (const [path, value] of Object.entries(r.settings ?? {})) lab.setting(r.name, path, value);
    for (const [to, dev] of r.routes ?? []) lab.route(r.name, to, '', dev);
  }
  if (net.me.gateway) lab.route('me', 'default', net.me.gateway);

  for (const [i, c] of net.crowds.entries()) {
    const box = `crowd${i}`;
    lab.addBox(box);
    const port = lab.seatCrowd(box, c, c.things);
    if (c.keptApart) lab.isolate(port);
    const quiet = c.things.filter((t) => t.quiet).map((t) => t.ip);
    const deaf = c.things.filter((t) => t.deaf).map((t) => t.ip);
    lab.rules(box, `table ip lab {
      counter industrial {}
      chain in { type filter hook input priority 0;
        tcp dport ${set([NEVER_TCP])} counter name industrial
        udp dport 47808 counter name industrial
        ${quiet.length ? `ip daddr ${set(quiet)} icmp type echo-request drop` : ''}
        ${deaf.length ? `ip daddr ${set(deaf)} drop` : ''}
      }
    }`);
    stops.push(await play(box, c.things));
    const met = c.things.filter((t) => t.met);
    if (met.length) lab.greet('me', met.map((t) => t.ip));
    for (const t of met) if (t.met === 'left') lab.unplug(box, t.ip);
  }
  lab.nameServers(net.dns ?? []);
  // Multicast, broadcast, this computer itself and its name servers are fair game. Anything else outside the targets is not.
  const allowed = [...net.stayIn, '127.0.0.0/8', '224.0.0.0/4', '255.255.255.255/32', ...(net.dns ?? []).map((d) => `${d}/32`)];
  lab.rules('me', `table ip lab {
    counter outside {}
    set fair { type ipv4_addr; flags interval; auto-merge; elements = ${set(allowed)}; }
    chain out { type filter hook output priority 0;
      ip daddr != @fair counter name outside
    }
  }`);

  if (args.includes('--itself')) {
    const file = join(scratch, 'truth.json');
    writeFileSync(file, JSON.stringify({ hosts: net.truth.hosts, things: net.crowds.flatMap((c) => c.things).filter((t) => !net.unclear?.includes(t.ip)) }));
    const poke = inside('me', [...NODE, new URL('./poke.ts', import.meta.url).pathname, file], true);
    poke.stdout!.pipe(process.stdout);
    const code = await new Promise<number>((ok) => { poke.on('exit', (c) => ok(c ?? 1)); });
    const seen = await Promise.all(stops.map((s) => s()));
    lab.unplugAll();
    for (const e of seen.flatMap((s) => s.errors)) console.log(`  could not start: ${e}`);
    return code === 0 && !seen.some((s) => s.errors.length);
  }

  const programFile = instead || (net.program && new URL(`./${net.program}`, import.meta.url).pathname);
  if (programFile) {
    const program = spawn('ip', ['netns', 'exec', 'me', ...NODE, programFile], { stdio: 'inherit', env: { ...process.env, FAREND_LAB_NET: net.name } });
    const code = await new Promise<number>((ok) => { program.on('exit', (c) => ok(c ?? 1)); });
    await Promise.all(stops.map((s) => s()));
    const outside = lab.counters('me').outside ?? 0;
    lab.unplugAll();
    if (outside) console.log(`  FAIL  It stayed inside the addresses it was given: ${outside} packets went elsewhere`);
    return code === 0 && !outside;
  }

  const before = lab.sent('me');
  const [order, answerFile] = [join(scratch, 'order.json'), join(scratch, 'answer.json')];
  writeFileSync(order, JSON.stringify({ speed: 'normal', services: true, credentials: [], ...net.order }));
  rmSync(answerFile, { force: true });
  const scan = inside('me', [...NODE, new URL('./scan.ts', import.meta.url).pathname, order, answerFile], true);
  scan.stdout!.pipe(process.stdout);
  const hung = await new Promise<boolean>((ok) => {
    const late = setTimeout(() => { scan.kill('SIGKILL'); ok(true); }, (net.limit * 2 + 30) * 1000);
    scan.on('exit', () => { clearTimeout(late); ok(false); });
  });
  let answer: Answer = { networks: [], targets: [], report: null, error: 'The scan program ended without an answer', seconds: 0, peakMb: 0, found: 0, steps: [] };
  try { answer = JSON.parse(readFileSync(answerFile, 'utf8')) as Answer; } catch { /* said above */ }
  const sent = lab.sent('me') - before;
  const industrial = net.crowds.reduce((n, _c, i) => n + (lab.counters(`crowd${i}`).industrial ?? 0), 0);
  const outside = lab.counters('me').outside ?? 0;
  const outcome: Outcome = { answer, hung, sent, before: net.follows ? reports.get(net.follows) ?? null : null, counts: { industrial, outside }, seen: await Promise.all(stops.map((s) => s())) };
  const checks = new Checks();
  compare(checks, outcome, net.truth, net.limit);
  net.also?.(outcome, checks);
  lab.unplugAll();
  return { outcome, checks };
}

let bad = 0;
const chosen = NETWORKS.filter((n) => (wanted.length ? wanted.includes(n.name) : !n.ownKernel || own));
for (const net of NETWORKS.filter((n) => chosen.includes(n) || chosen.some((c) => c.follows === n.name))) {
  if (net.ownKernel && !own) { console.log(`\n${net.name}: skipped, because it could crowd out this computer's own connections. Try: node test/lab/vm.ts ${net.name}`); continue; }
  console.log(`\n${net.name}: ${net.about}`);
  const done = await run(net);
  if (typeof done === 'boolean') { bad += done ? 0 : 1; continue; }
  const { outcome: o, checks } = done;
  const r = o.answer.report;
  if (r) reports.set(net.name, r);
  if (keep) writeFileSync(join(keep, `${net.name}.json`), JSON.stringify({ ...o, truth: net.truth }, null, 1));
  console.log(`  ${o.answer.seconds.toFixed(1)} s, ${r?.hosts.length ?? 0} things, ${r?.switches.length ?? 0} switches, ${r?.links.length ?? 0} links, ${o.sent} packets sent, ${o.answer.peakMb.toFixed(0)} MB. ${o.answer.steps.map((s) => `${s.id} ${s.seconds.toFixed(1)}`).join(', ')}`);
  if (args.includes('--show') && r) {
    for (const h of r.hosts) console.log(`    ${h.ips.join(' ').padEnd(16)} ${h.mac || '-'.padEnd(17)}  ${h.kind.padEnd(13)} ${h.confidence.toFixed(2)}  ${(h.name || '(no name)').padEnd(28)} ${[h.maker, h.model].filter(Boolean).join(' ')}${h.online ? '' : ' [quiet]'}`);
    for (const a of r.advice) console.log(`    ${a.tone}: ${a.title}. ${a.text}`);
    for (const s of o.answer.steps) console.log(`    ${s.id}: ${s.state}, ${s.note}`);
  }
  for (const l of checks.failed) console.log(`  FAIL  ${l.what}: ${l.detail}`);
  console.log(`  ${checks.lines.length - checks.failed.length} of ${checks.lines.length} checks passed`);
  bad += checks.failed.length;
}
console.log(bad ? `\n${bad} checks failed.` : '\nEverything passed.');
process.exit(bad ? 1 : 0);
