// Compares what a scan said with what is really there.
import { ScanReport, type DeviceKind, type Host } from '../../shared/schema.ts';
import type { Answer } from './scan.ts';
import type { Seen } from './things.ts';

export type Truth = {
  /** Everything that should be found, by address. Whatever is left out is not checked. */
  hosts: Record<string, { mac?: string; name?: string | RegExp; kind?: DeviceKind[]; maker?: string; /** Somebody's phone passing through: found, but not something to write down. */ visits?: true }>;
  /** [switch address, port number on the switch, address of what is on the end of it] */
  links?: [string, number, string][];
  /** Addresses that may turn up but don't have to. */
  maybe?: string[];
};
export type Outcome = { answer: Answer; seen: Seen[]; counts: Record<string, number>; sent: number; hung: boolean; /** What the scan of an earlier network said, for a network that follows on from one. */ before: ScanReport | null };
export type Line = { ok: boolean; what: string; detail: string };

export class Checks {
  lines: Line[] = [];
  ok(what: string, ok: boolean, detail = ''): void { this.lines.push({ ok, what, detail: ok ? '' : detail }); }
  /** Passes when nothing is on the list, and otherwise shows the first few. */
  none(what: string, bad: string[]): void { this.ok(what, bad.length === 0, `${bad.length}: ${bad.slice(0, 8).join('; ')}${bad.length > 8 ? '; ...' : ''}`); }
  get failed(): Line[] { return this.lines.filter((l) => !l.ok); }
}

const hostAt = (hosts: Host[], ip: string): Host | undefined => hosts.find((h) => h.ips.includes(ip));

export function compare(t: Checks, o: Outcome, truth: Truth, limit: number): void {
  const { report, error, seconds } = o.answer;
  t.ok('The program ended by itself', !o.hung, 'it was still running and had to be stopped');
  t.none('Every pretend device started', o.seen.flatMap((s) => s.errors));
  t.ok('The scan finished', !!report, error);
  t.ok('It never touched industrial ports', !o.counts.industrial, `${o.counts.industrial} packets`);
  t.ok('It sent nothing to a printer’s raw port', o.seen.every((s) => s.printed === 0), 'bytes were sent');
  t.ok('It never tried to change a switch', o.seen.every((s) => s.writes === 0), 'it did');
  t.ok('It stayed inside the addresses it was given', !o.counts.outside, `${o.counts.outside} packets went elsewhere`);
  t.none('It only read web pages', [...new Set(o.seen.flatMap((s) => s.requests).filter((r) => !/^(GET|HEAD) /.test(r)))]);
  if (!report) return;
  t.ok(`It took under ${limit} seconds`, seconds < limit, `${seconds.toFixed(1)} s`);
  const valid = ScanReport.safeParse(report);
  t.ok('The report is well formed', valid.success, valid.success ? '' : valid.error.issues.slice(0, 4).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  t.none('No step failed', report.stages.filter((s) => s.state === 'failed').map((s) => `${s.id}: ${s.note}`));

  const { hosts } = report;
  const want = Object.entries(truth.hosts);
  t.none('Found everything', want.filter(([ip]) => !hostAt(hosts, ip)).map(([ip]) => ip));
  const known = new Set([...Object.keys(truth.hosts), ...(truth.maybe ?? [])]);
  t.none('Made nothing up', hosts.filter((h) => !h.ips.some((ip) => known.has(ip))).map((h) => `${h.key} ${h.ips.join(',')} ${h.name}`));
  const twice = want.map(([ip]) => [ip, hosts.filter((h) => h.ips.includes(ip)).length] as const).filter(([, n]) => n > 1);
  t.none('Listed each thing once', twice.map(([ip, n]) => `${ip} ${n} times`));
  const wrong = (check: (h: Host, w: Truth['hosts'][string]) => string | false): string[] =>
    want.flatMap(([ip, w]) => { const h = hostAt(hosts, ip); const bad = h && check(h, w); return bad ? [`${ip} ${bad}`] : []; });
  t.none('Hardware addresses are right', wrong((h, w) => w.mac !== undefined && h.mac !== w.mac && `has ${h.mac || 'none'}, should be ${w.mac || 'none'}`));
  t.none('Names are right', wrong((h, w) => w.name !== undefined && !(typeof w.name === 'string' ? h.name === w.name : w.name.test(h.name)) && `is called '${h.name}', should be ${w.name}`));
  t.none('Kinds are right', wrong((h, w) => !!w.kind && !w.kind.includes(h.kind) && `is '${h.kind}', should be ${w.kind.join(' or ')} (${h.because.join(', ')})`));
  t.none('Makers are right', wrong((h, w) => w.maker !== undefined && h.maker !== w.maker && `made by '${h.maker}', should be ${w.maker}`));
  t.none('No control characters or markup got into a name', hosts.filter((h) => /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test([h.name, h.model, h.maker, h.system, ...h.names.map((n) => n.name), ...h.services.map((s) => s.detail), ...h.because].join(' '))).map((h) => h.key));

  if (truth.links) {
    const keyOf = (ip: string): string => hostAt(hosts, ip)?.key ?? `nobody at ${ip}`;
    const say = (l: { switchKey: string; portIndex: number }): string => `${l.switchKey} port ${l.portIndex}`;
    const missing = truth.links.filter(([sw, port, far]) => !report.links.some((l) => l.switchKey === keyOf(sw) && l.portIndex === port && l.hostKey === keyOf(far)));
    t.none('Worked out what is on every switch port', missing.map(([sw, port, far]) => `${sw} port ${port} should be ${far}, says ${report.links.filter((l) => l.switchKey === keyOf(sw) && l.portIndex === port).map((l) => `${l.hostKey} (${l.confidence})`).join(' and ') || 'nothing'}`));
    const extra = report.links.filter((l) => l.confidence !== 'guess' && !truth.links!.some(([sw, port, far]) => l.switchKey === keyOf(sw) && l.portIndex === port && l.hostKey === keyOf(far)));
    t.none('Claimed no cable that is not there', extra.map((l) => `${say(l)} to ${l.hostKey}: ${l.confidence}, ${l.because}`));
  }
}
