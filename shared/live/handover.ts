// The note one technician would leave for the next: a few plain sentences, most important first.
import { describeEnd, lookup } from '../lookup.ts';
import type { Device, Host, Site, SiteLive } from '../schema.ts';
import { wholeRun } from '../trace.ts';
import { capital, count } from '../words.ts';
import { SILENT } from './match.ts';
import { hostTitle } from './names.ts';
import { networkOf } from './network.ts';
import { farGear } from './paths.ts';
import { freePorts } from './state.ts';
import { factsFor, type Facts } from './suggest/facts.ts';
import { suggestions } from './suggest/index.ts';
import { outages, sawNothing, type Outage, type Quiet } from './suggest/quiet.ts';
import { portWords } from './suggest/say.ts';
import { answeringSwitches } from './switches.ts';
import type { Sentence, Suggestion, Target } from './types.ts';
import { comesAndGoes } from './visitors.ts';
import { daysAgo, timeOrDay, whenItWas } from './when.ts';

type Link = { text: string; to: Target };
type Part = Sentence['parts'][number];
const MOST = 6;

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
/** A number to start a sentence with. */
const atStart = (n: number): string => NUMBERS[n] ?? n.toLocaleString('en-AU');

function line(tone: Sentence['tone'], ...parts: Part[]): Sentence {
  const joined: Part[] = [];
  for (const p of parts) {
    const last = joined.at(-1);
    if (typeof p === 'string' && typeof last === 'string') joined[joined.length - 1] = last + p; else if (p !== '') joined.push(p);
  }
  return { tone, parts: joined };
}

/** 'A', 'A and B', 'A, B and C', 'A, B and 4 more', like listOf() in ../words.ts but with links. */
function linksTo(items: Link[], max = 3): Part[] {
  const shown = items.length > max ? items.slice(0, max - 1) : items;
  const more = items.length - shown.length;
  const parts = shown.flatMap((x, i): Part[] => [i === 0 ? '' : i === shown.length - 1 && !more ? ' and ' : ', ', x]);
  return more ? [...parts, ` and ${more} more`] : parts;
}
const toDevice = (d: Device): Link => ({ text: d.name, to: { type: 'device', id: d.id } });
const names = (list: Quiet[]): Part[] => linksTo(list.map((q) => toDevice(q.device)));

/** Two to six sentences for the top of a site. Pieces with `to` are links. */
export function handover(site: Site, live: SiteLive, now: string): Sentence[] {
  const f = factsFor(site, live);
  if (!site.devices.length) return emptySite(f);
  return [...howItIs(f, now), ...worthKnowing(f), ...flagged(site), ...silentSwitches(f), ...roomLeft(f), theRecord(site)].slice(0, MOST);
}

const SAW_NOTHING = line('look', 'The last scan saw nothing at all, so check the connection of the computer that ran it.');
const isScanned = (f: Facts): boolean => f.live.lastScan !== null || f.live.hosts.length > 0;
/** A page opened with the code from a label is not told where the scan looked. A visitor can't change logins or what is on watch, so the note says nothing of those. */
const isShared = (f: Facts): boolean => f.live.lastScan?.vantage.targets.length === 0;

function emptySite(f: Facts): Sentence[] {
  const { racks } = f.site;
  const [rack] = racks;
  const nothing = !rack ? line('plain', 'Nothing has been written down for this site yet.')
    : line('plain', 'There is nothing in ', racks.length === 1 ? { text: rack.name, to: { type: 'rack', id: rack.id } } : 'the racks', ' yet.');
  if (!isScanned(f)) return [nothing, line('plain', 'The network hasn’t been scanned either. A scan finds what is there, so nobody has to type it all in.')];
  if (sawNothing(f)) return [nothing, SAW_NOTHING];
  const found = f.live.hosts.filter((h) => h.online && !f.isHidden(h)).length;
  return [nothing, line('look', `The last scan found ${count(found, 'thing')} on the network, ready to go into the record.`)];
}

/* ------------------------------------------------------------------ what is answering */

function howItIs(f: Facts, now: string): Sentence[] {
  if (!isScanned(f)) return [line('plain', 'This network hasn’t been scanned yet, so there is no telling what is answering.')];
  if (sawNothing(f)) return [SAW_NOTHING];
  const all = f.site.devices.flatMap((d) => {
    const h = f.hostOf(d.id);
    return SILENT.has(d.kind) || (h && f.isHidden(h)) ? [] : [{ d, h }];
  });
  const watched = all.filter((x) => x.d.watch);
  if (!watched.length) return [nothingOnWatch(all.flatMap(({ d, h }) => (h && !comesAndGoes(d, h) ? [h.online] : [])), isShared(f))];

  const down = outages(f);
  const quiet = new Set(down.flatMap((o) => [o.first, ...o.others]).map((q) => q?.device.id));
  const links = (is: (d: Device, h: Host | null) => boolean): Link[] => watched.filter(({ d, h }) => is(d, h)).map((x) => toDevice(x.d));
  const isAway = (d: Device, h: Host): boolean => !h.online && comesAndGoes(d, h);
  const wide = down.filter((o) => o.others.length > 0).sort((a, b) => b.others.length - a.others.length);
  return [...wideOutages(wide, now), ...theRest(f, {
    alone: down.flatMap((o) => (o.first && !o.others.length ? [o.first] : [])),
    never: links((_, h) => !h), away: links((d, h) => h !== null && isAway(d, h)), up: links((d, h) => h !== null && !quiet.has(d.id) && !isAway(d, h)),
    isRest: wide.length > 0,
  }, now)];
}

function nothingOnWatch(seen: boolean[], shared: boolean): Sentence {
  const up = seen.filter(Boolean).length;
  const quiet = seen.length - up;
  const words = !seen.length ? 'Nothing in the record has turned up in a scan yet'
    : `${up ? count(up, 'recorded device') : 'None of the recorded devices'} ${up === 1 ? 'is' : 'are'} answering${quiet && up ? `, and ${quiet} ${quiet === 1 ? 'has' : 'have'} gone quiet` : ''}`;
  return line('plain', `${words}.${shared ? '' : ' Nothing is on watch, so nobody will be told when that changes.'}`);
}

/** When the first of them went, and whether they all went at what reads as the same time. */
function whenTheyWent(list: Quiet[], now: string): { first: string; isTogether: boolean } {
  const first = list.map((q) => q.host.lastSeen).reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a));
  return { first, isTogether: list.every((q) => timeOrDay(q.host.lastSeen, now) === timeOrDay(first, now)) };
}

/** 'quiet since 2:14 pm', 'both quiet since yesterday' or 'the first of them quiet since Monday' */
function quietSince(list: Quiet[], now: string): string {
  const { first, isTogether } = whenTheyWent(list, now);
  const who = list.length === 1 ? '' : !isTogether ? 'the first of them ' : list.length === 2 ? 'both ' : 'all ';
  return `${who}quiet since ${timeOrDay(first, now)}`;
}

/** 'has been quiet since 2:14 pm' or 'have gone quiet, the first of them yesterday' */
function haveBeenQuiet(list: Quiet[], now: string): string {
  const { first, isTogether } = whenTheyWent(list, now);
  const has = list.length === 1 ? 'has' : 'have';
  return isTogether ? `${has} been quiet since ${timeOrDay(first, now)}` : `${has} gone quiet, the first of them ${whenItWas(first, now)}`;
}

/** Something that carries traffic has gone, and taken other things with it. */
function wideOutages(wide: Outage[], now: string): Sentence[] {
  if (wide.length > 2) {
    const behind = wide.reduce((n, o) => n + o.others.length, 0);
    return [line('fault', ...linksTo(wide.map((o) => toDevice(o.cause))), ` have gone quiet, and so have ${behind} things behind them.`)];
  }
  return wide.map(({ cause, first, others, power }) => {
    if (power) {
      const more = power.behind ? `, and so ${power.behind === 1 ? 'has' : 'have'} ${count(power.behind, 'thing')} behind it` : '';
      return line('fault', 'Everything on ', toDevice(cause), ` has been quiet since ${timeOrDay(power.since, now)}${more}. Start there.`);
    }
    if (!first) return line('fault', `${atStart(others.length)} things behind `, toDevice(cause), ` ${haveBeenQuiet(others, now)}. Start there.`);
    const behind = others.length > 3 ? [`${others.length} things`] : names(others);
    return line('fault', toDevice(cause), ` ${haveBeenQuiet([first], now)}, and so ${others.length === 1 ? 'has' : 'have'} `, ...behind, ' behind it.');
  });
}

type Rest = {
  alone: Quiet[];
  /** No scan has ever seen them. */
  never: Link[];
  /** Things people carry about that are not here just now. */
  away: Link[];
  up: Link[];
  /** Something bigger has been said first. */
  isRest: boolean;
};

function theRest(f: Facts, { alone, never, away, up, isRest }: Rest, now: string): Sentence[] {
  const tone = alone.length ? 'fault' : never.length ? 'look' : 'good';
  const is = (list: unknown[], one: string, many: string): string => (list.length === 1 ? one : many);
  if (alone.length + never.length + away.length + up.length === 1 && !isRest) {
    const how = up.length ? 'it is answering' : alone.length ? `it ${haveBeenQuiet(alone, now)}` : never.length ? 'no scan has seen it yet' : 'it isn’t on the network just now';
    return [line(tone, ...names(alone), ...never, ...away, ...up, ` is the only thing on watch, and ${how}.`)];
  }
  if (!up.length) return [
    ...(alone.length ? [line('fault', `Nothing ${isRest ? 'else ' : ''}on watch is answering. `, ...names(alone), ` ${haveBeenQuiet(alone, now)}.`)] : []),
    ...(never.length ? [line('look', ...linksTo(never), ` ${is(never, 'is on watch, but no scan has seen it', 'are on watch, but no scan has seen them')} yet.`)] : []),
    ...(away.length ? [line('plain', ...linksTo(away), ` ${is(away, 'is on watch, but isn’t', 'are on watch, but aren’t')} on the network just now.`)] : []),
  ];
  const except = [
    alone.length ? [...names(alone), `, ${quietSince(alone, now)}`] : [],
    never.length ? [...linksTo(never), ', which no scan has seen yet'] : [],
    away.length ? [...linksTo(away), `, which ${is(away, 'comes and goes', 'come and go')}`] : [],
  ].filter((x) => x.length);
  const scannedAt = f.live.lastScan?.finishedAt ?? now;
  const isOld = daysAgo(scannedAt, now) > 0;
  const start = isOld ? `At the last scan, ${whenItWas(scannedAt, now)}, everything` : 'Everything';
  return [line(tone, `${start} ${isRest ? 'else ' : ''}on watch ${isOld ? 'was' : 'is'} answering${except.length ? ' except ' : ''}`,
    ...except.flatMap((x, i): Part[] => [i === 0 ? '' : i === except.length - 1 ? ', and ' : ', ', ...x]), '.')];
}

/* ------------------------------------------------------------------ what the network and the record disagree about */

function worthKnowing(f: Facts): Sentence[] {
  const all = suggestions(f.site, f.live).filter((s) => s.confidence !== 'guess');
  const of = (kind: Suggestion['kind'], tone?: Suggestion['tone']): Suggestion[] => all.filter((s) => s.kind === kind && (!tone || s.tone === tone));
  const wrong = [...of('different-far-end'), ...of('moved')];
  const slow = of('slow-link');
  const fresh = of('new-device');
  const swapped = of('details', 'look');
  const things = (list: Suggestion[], one: (s: Suggestion) => Sentence, many: string): Sentence[] =>
    (list.length < 2 ? list.map(one) : [line('look', `${atStart(list.length)} ${many}: `, ...linksTo(list.map((s) => subject(f, s))), '.')]);
  return [
    ...of('loop', 'fault').slice(0, 1).map((s) => fromTitle(f, s, 'fault')),
    ...things(wrong, (s) => fromTitle(f, s, 'look', s.kind === 'moved' ? ', and the record doesn’t know yet' : ' as the record says'), 'things aren’t plugged in where the record says'),
    ...things(slow, (s) => fromTitle(f, s, 'look', ', slower than it should be'), 'things are linked slower than they should be'),
    ...newDevices(f, fresh),
    ...things(swapped, (s) => fromTitle(f, s, 'look'), 'things look like they have been replaced'),
    ...of('loop', 'look').slice(0, 1).map((s) => fromTitle(f, s, 'look')),
  ];
}

/** What a finding is about, as a link. For a slow cable that is whatever is on the far end of it. */
function subject(f: Facts, s: Suggestion): Link {
  const { about } = s;
  if (about.type === 'host') { const h = networkOf(f.live).host.get(about.key); return { text: h ? hostTitle(h) : 'something', to: about }; }
  if (about.type !== 'port') return about.type === 'device' ? toDevice(f.l.device.get(about.id) as Device) : { text: 'this site', to: about };
  const sw = answeringSwitches(f.site, f.live).get(about.deviceId);
  const port = sw?.ports.get(about.portId);
  const far = s.kind === 'slow-link' && sw && port ? farGear(f.site, f.live, sw, about.portId, port) : null;
  return far?.is === 'recorded' ? toDevice(far.device) : { text: portWords(f.site, about), to: about };
}

/** A finding's title as a sentence, with the thing it is about as a link. */
function fromTitle(f: Facts, s: Suggestion, tone: Sentence['tone'], more = ''): Sentence {
  const link = subject(f, s);
  const at = s.title.indexOf(link.text);
  return at < 0 ? line(tone, `${s.title}${more}.`) : line(tone, s.title.slice(0, at), link, `${s.title.slice(at + link.text.length)}${more}.`);
}

function newDevices(f: Facts, fresh: Suggestion[]): Sentence[] {
  if (!fresh.length) return [];
  if (fresh.length > 3) return [line('look', `${atStart(fresh.length)} things on the network aren’t in the record yet.`)];
  return [line('look', fresh.length === 1 ? 'One device has joined that isn’t in the record: ' : `${atStart(fresh.length)} devices have joined that aren’t in the record: `, ...linksTo(fresh.map((s) => subject(f, s))), '.')];
}

/* ------------------------------------------------------------------ what somebody wrote down */

function flagged(site: Site): Sentence[] {
  const devices = site.devices.filter((d) => d.status === 'flagged');
  // A flagged cable on the way to something flagged is the same story, and so are two flagged cables on one run.
  const told = new Set<string>(devices.map((d) => d.id));
  const cables = site.cables.filter((c) => {
    if (c.status !== 'flagged') return false;
    const run = wholeRun(site, { cableId: c.id });
    const isTold = run.steps.some((s) => told.has(s.type === 'port' ? s.deviceId : s.cableId));
    for (const id of run.cables) told.add(id);
    return !isTold;
  });
  const found = [
    ...devices.map((d) => ({ link: toDevice(d), why: d.flag })),
    ...cables.map((c) => ({ link: { text: c.label ? `cable ${c.label}` : `the cable from ${describeEnd(site, c.a)}`, to: { type: 'cable', id: c.id } } satisfies Link, why: c.flag })),
  ];
  const [first] = found;
  if (!first) return [];
  if (found.length > 1) return [line('look', `${atStart(found.length)} things are flagged: `, ...linksTo(found.map((x) => x.link)), '.')];
  return [line('look', { ...first.link, text: capital(first.link.text) }, first.why ? ` is flagged: “${first.why}”` : ' is flagged, but nobody wrote down why.')];
}

const switchesIn = (site: Site): Device[] => site.devices.filter((d) => d.kind === 'switch');

function silentSwitches(f: Facts): Sentence[] {
  const switches = switchesIn(f.site);
  const known = answeringSwitches(f.site, f.live);
  if (!f.live.lastScan || isShared(f) || sawNothing(f) || !switches.length || switches.some((d) => known.has(d.id) || f.hostOf(d.id)?.online === false)) return [];
  return [switches.length === 1 ? line('plain', toDevice(switches[0]), ' hasn’t said what is plugged into it. Save its login, and the next scan will ask.')
    : line('plain', 'None of the switches have said what is plugged into them. Save their logins, and the next scan will ask.')];
}

/** How many more things could be plugged in. */
function roomLeft(f: Facts): Sentence[] {
  const switches = switchesIn(f.site).map((d) => ({ d, free: freePorts(f.site, f.live, d) })).sort((a, b) => b.free.length - a.free.length);
  const [most] = switches;
  if (!most) return [];
  const free = switches.flatMap((x) => x.free);
  const powered = free.filter((p) => p.group.poe !== 'none').length;
  const power = !powered ? '' : powered === free.length ? (powered === 1 ? ', with PoE' : ', all with PoE') : `, ${powered} with PoE`;
  if (switches.length === 1) return [line('plain', toDevice(most.d), ` has ${free.length ? count(free.length, 'free port') : 'no free ports left'}${power}.`)];
  if (!free.length) return [line('plain', 'None of the switches has a free port left.')];
  const start = `There ${free.length === 1 ? 'is' : 'are'} ${count(free.length, 'free port')}`;
  if (switches.length > 3) return [line('plain', `${start} across ${switches.length} switches${power}, the most on `, toDevice(most.d), '.')];
  const parts = switches.flatMap(({ d, free: mine }, i): Part[] => [i === 0 ? '' : i === switches.length - 1 ? ' and ' : ', ', `${mine.length || 'none'} on `, toDevice(d)]);
  return [line('plain', `${start}${power}: `, ...parts, '.')];
}

function theRecord(site: Site): Sentence {
  const { devices, cables } = site;
  const unsure = (list: { status: string }[]): number => list.filter((x) => x.status === 'to-confirm').length;
  const left = ([['devices', unsure(devices), 'device'], ['cables', unsure(cables), 'cable']] as const).filter(([, n]) => n > 0);
  if (left.length) return line('plain', 'Some of the record still needs confirming: ', ...left.flatMap(([list, n, one], i): Part[] => [i ? ' and ' : '', { text: count(n, one), list }]), '.');
  if (!cables.length) return line('plain', `The record has ${count(devices.length, 'device')} but no cables yet, so there is nothing to follow.`);
  const isAllSure = [...devices, ...cables].every((x) => x.status === 'confirmed');
  return line('plain', `The record has ${count(devices.length, 'device')} and ${count(cables.length, 'cable')}${isAllSure ? ', all confirmed' : ''}.`);
}
