// What a person would do with a scan, and whether the site that comes out is the site that is really there.
import { applyOps } from '../../shared/ops.ts';
import { matchPorts, mergeScan, suggestions, type Suggestion } from '../../shared/live.ts';
import { templateOf } from '../../shared/lookup.ts';
import { emptyLive, makeSite } from '../../shared/make.ts';
import { networkMap } from '../../shared/trace.ts';
import type { ScanReport, Site, SiteLive } from '../../shared/schema.ts';
import type { Checks, Truth } from './check.ts';

const worded = (list: Suggestion[]): string[] => list.map((s) => `${s.kind}: ${s.title} (${s.detail})`);

const NOTHING = makeSite({ id: 'rebuilt', name: 'Rebuilt from a scan' });

/** Says yes to everything until there is nothing left to say yes to. */
function sayYes(t: Checks, start: Site, live: SiteLive): Site {
  let site = start;
  const refused: string[] = [];
  let presses = 0;
  for (; presses < 6; presses++) {
    const yes = suggestions(site, live).filter((s) => s.ops.length);
    if (!yes.length) break;
    try { site = applyOps(site, yes.flatMap((s) => s.ops)).site; } catch (e) {
      refused.push(`all together: ${String(e)}`);
      for (const s of yes) try { site = applyOps(site, s.ops).site; } catch (again) { refused.push(`${s.title}: ${String(again)}`); }
    }
  }
  t.none('Every suggestion can be accepted', refused);
  t.ok('Saying yes to everything settles down', presses < 6, `still asking after ${presses} goes: ${worded(suggestions(site, live).filter((s) => s.ops.length)).slice(0, 4).join('; ')}`);
  return site;
}

/** Starts with nothing, scans once, and puts everything in the record. */
export function fromNothing(t: Checks, report: ScanReport, truth: Truth): void {
  const live = mergeScan(emptyLive(NOTHING.id), report);
  compareSite(t, sayYes(t, NOTHING, live), live, truth);
}

/** Puts everything in the record after a scan that couldn't find out much, and again after one that could. It should end up as good as if the first one had known it all. */
export function inTwoGoes(t: Checks, first: ScanReport, second: ScanReport, truth: Truth): void {
  const before = mergeScan(emptyLive(NOTHING.id), first);
  const live = mergeScan(before, second);
  compareSite(t, sayYes(t, sayYes(t, NOTHING, before), live), live, truth);
}

function compareSite(t: Checks, site: Site, live: SiteLive, truth: Truth): void {
  const at = (ip: string) => site.devices.find((d) => d.ip === ip);
  t.none('Every device is in the record', Object.keys(truth.hosts).filter((ip) => !at(ip) && !truth.hosts[ip].visits));
  t.none('Phones passing through are not', Object.keys(truth.hosts).filter((ip) => at(ip) && truth.hosts[ip].visits));
  const known = Object.entries(truth.hosts).flatMap(([ip, h]) => { const d = at(ip); return d ? [{ ip, d, h }] : []; });
  t.none('Devices are written down by name', known.filter(({ d, h }) => h.name && !(typeof h.name === 'string' ? d.name === h.name : h.name.test(d.name))).map(({ ip, d, h }) => `${ip} is written down as '${d.name}', should be ${h.name}`));
  t.none('And as what they are', known.filter(({ d, h }) => h.kind && !h.kind.includes(d.kind)).map(({ ip, d, h }) => `${ip} is written down as '${d.kind}', should be ${h.kind!.join(' or ')}`));
  const twice = site.devices.filter((d) => d.mac && site.devices.some((x) => x !== d && x.mac === d.mac));
  t.none('No device is in the record twice', twice.map((d) => d.name));
  const joined = networkMap(site).links;
  const wrong = (truth.links ?? []).flatMap(([sw, index, far]) => {
    const [a, b] = [at(sw), at(far)];
    const view = live.switches.find((v) => v.hostKey === a?.mac.replaceAll(':', '-'));
    if (!a || !b || !view) return [`${sw} port ${index}: ${!a ? 'no such switch' : !b ? 'no such device' : 'nothing heard from the switch'}`];
    const portId = [...matchPorts(templateOf(site, a), view)].find(([, p]) => p.index === index)?.[0];
    const there = joined.some((l) => (l.a.deviceId === a.id && l.a.portId === portId && l.b.deviceId === b.id) || (l.b.deviceId === a.id && l.b.portId === portId && l.a.deviceId === b.id));
    return there ? [] : [`${a.name} ${portId ?? `(no port ${index} on ${templateOf(site, a).model})`} to ${b.name}`];
  });
  t.none('Every cable is in the record, in the right port', wrong);
  t.ok('And no others', joined.length <= (truth.links?.length ?? 0), `${joined.length} connections, ${truth.links?.length} are real`);
}

/** With a record that is already right, a scan should find nothing wrong with it. */
export function noFalseAlarms(t: Checks, report: ScanReport, record: Site, expected: RegExp[]): Suggestion[] {
  const list = suggestions(record, mergeScan(emptyLive(record.id), report));
  t.none('It raises no false alarms about a record that is right', worded(list.filter((s) => s.tone !== 'tidy' && !expected.some((e) => e.test(`${s.kind}: ${s.title}`)))));
  return list;
}

/** After changes on site: each one is noticed, and nothing else is made up. */
export function whatChanged(t: Checks, record: Site, before: ScanReport, after: ScanReport, changes: Record<string, RegExp>, expected: RegExp[]): void {
  const list = suggestions(record, mergeScan(mergeScan(emptyLive(record.id), before), after));
  const said = list.map((s) => `${s.kind}: ${s.title}`);
  for (const [what, words] of Object.entries(changes)) t.ok(what, said.some((s) => words.test(s)), `it only said ${said.join('; ') || 'nothing'}`);
  t.none('It makes up no other changes', worded(list.filter((s) => s.tone !== 'tidy' && ![...expected, ...Object.values(changes)].some((e) => e.test(`${s.kind}: ${s.title}`)))));
  // Saying yes to what can be fixed in the record leaves only what has to be fixed on site.
  const fixed = applyOps(record, list.filter((s) => s.kind !== 'new-device').flatMap((s) => s.ops)).site;
  const left = suggestions(fixed, mergeScan(mergeScan(emptyLive(record.id), before), after)).filter((s) => s.ops.length && s.kind !== 'new-device');
  t.none('Saying yes settles every change that is only about the record', worded(left));
}
