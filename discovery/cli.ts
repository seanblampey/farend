// Tries the scanner from a terminal, without the website.
//   node discovery/cli.ts --targets 10.0.0.0/24
import { parseArgs } from 'node:util';
import type { Host, ScanReport, Stage } from '../shared/schema.ts';
import { DEVICE_KINDS, count } from '../shared/words.ts';
import { ScanError, listNetworks, runScan } from './index.ts';

const USAGE = `Looks at a network and lists what is on it.

  node discovery/cli.ts --targets 10.0.0.0/24

  --targets      What to look at, with commas in between: 10.0.0.0/24,10.0.1.10-50
  --gentle       Go slowly, for old or delicate equipment
  --no-services  Don’t look for open doors
  --json         Print everything that was found, as JSON`;

const complain = (line: string): void => { process.stderr.write(`${line}\n`); };

async function main(): Promise<number> {
  let given;
  try {
    given = parseArgs({ options: { targets: { type: 'string', multiple: true }, gentle: { type: 'boolean' }, services: { type: 'boolean', default: true }, json: { type: 'boolean' }, help: { type: 'boolean' } }, allowNegative: true }).values;
  } catch { complain(`Part of that isn’t something this understands.\n\n${USAGE}`); return 2; }
  if (given.help) { console.log(USAGE); return 0; }
  if (!given.targets) {
    const networks = await listNetworks();
    complain(`${USAGE}\n\nThis computer is on:\n${networks.map((n) => `  ${n.cidr.padEnd(20)} ${n.adapter}${n.suggested ? ', most likely the one you want' : ''}`).join('\n') || '  no network at all'}`);
    return 2;
  }

  const stop = new AbortController();
  process.once('SIGINT', () => stop.abort());
  try {
    const report = await runScan({
      targets: given.targets, speed: given.gentle ? 'gentle' : 'normal', services: given.services, credentials: [], allowPublic: process.env.FAREND_ALLOW_PUBLIC === '1', allowOwn: true,
      signal: stop.signal, onStages: showProgress(), onProblem: (step, e) => complain(`The '${step}' step went wrong: ${e instanceof Error ? e.stack : String(e)}`),
    });
    console.log(given.json ? JSON.stringify(report, null, 2) : table(report));
    return 0;
  } catch (e) {
    if (stop.signal.aborted) { complain('Stopped.'); return 130; }
    if (e instanceof ScanError) { complain(e.message); return 1; }
    throw e;
  }
}

/** One line for each step as it ends, and on a real terminal a moving line for the one under way. */
function showProgress(): (stages: Stage[]) => void {
  const ended = new Set<string>();
  const live = process.stderr.isTTY;
  return (stages) => {
    if (live) process.stderr.write('\r\x1b[K');
    for (const s of stages) if (['done', 'skipped', 'failed'].includes(s.state) && !ended.has(s.id)) { ended.add(s.id); complain(`${String(ended.size)}/8  ${s.id.padEnd(10)} ${s.state === 'done' ? '' : `${s.state}: `}${s.note}`); }
    const now = stages.find((s) => s.state === 'running');
    if (live && now) process.stderr.write(`     ${`${Math.round(now.progress * 100)}%`.padStart(4)}  ${now.note}`.slice(0, (process.stderr.columns ?? 80) - 1));
  };
}

function table({ hosts, advice }: ScanReport): string {
  const row = (h: Host): string[] => [h.ips[0] ?? '', h.name || '(no name)', h.kind === 'other' ? 'Not sure' : DEVICE_KINDS[h.kind].one, `${h.maker} ${h.model}`.trim(), h.mac, h.online ? '' : 'gone quiet'];
  const rows = [['Address', 'Name', 'What it is', 'Made by', 'Hardware address (MAC)', ''], ...hosts.map(row)];
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return [...rows.map((r) => r.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd()), '', `${count(hosts.length, 'device')}.`, ...advice.map((a) => `\n${a.title}. ${a.text}`)].join('\n');
}

process.exitCode = await main();
