// The on-site helper with a pretend scanner, a pretend Farend on 127.0.0.1 and a clock that can be moved.
// server/helper.test.ts has it talk to a real Farend.
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanOptions } from '../discovery/index.ts';
import { type Look, placeOf } from '../discovery/place.ts';
import { AT, host, mac } from '../shared/live/test-kit.ts';
import type { Host, NetworkChoice, ScanReport } from '../shared/schema.ts';
import { type Tools, runHelper } from './helper.ts';

const TOKEN = `far_${'t'.repeat(43)}`;
const HOUR = 3_600_000;

let farend: Server;
let address: string;
let folder: string;
let answer: { status: number; body: string | Buffer; headers?: Record<string, string>; never?: boolean };
let said: string[];
/** Every look so far, and how often it was sent. */
let looks: { options: ScanOptions; sent: number }[];
let got: ScanReport[];
let networks: NetworkChoice[];
let around: Host[];
let find: (o: ScanOptions) => Promise<ScanReport>;
let ahead: number;
let stop: AbortController;

const network = (cidr: string, p: Partial<NetworkChoice> = {}): NetworkChoice => ({ adapter: 'eth0', ip: cidr.replace(/0\/\d+$/, '50'), cidr, gateway: cidr.replace(/0\/\d+$/, '1'), size: 254, type: 'wired', suggested: true, ...p });
const at = (n: number, p: Partial<Host> = {}): Host => host({ mac: mac(n), ips: [`10.20.0.${n}`], ...p });
const vantage = (): ScanReport['vantage'] => ({ machine: 'shop-pi', networks: networks.map(({ adapter, ip, cidr, gateway }) => ({ adapter, ip, cidr, gateway })), targets: networks.map((n) => n.cidr) });
const report = (): ScanReport => ({ id: 'scan_x', startedAt: AT, finishedAt: AT, vantage: vantage(), stages: [], hosts: around, switches: [], links: [], advice: [] });

const HOME = [at(1), at(20), at(30), at(31), at(40)];
const NEW_ROUTER = at(1, { mac: mac(90) });
const CAFE = [1, 20, 21, 22, 23].map((n) => at(n, { mac: mac(n + 100) }));

beforeEach(async () => {
  farend = createServer((q, r) => {
    const parts: Buffer[] = [];
    q.on('data', (d: Buffer) => { parts.push(d); }).on('end', () => {
      looks.at(-1)!.sent++;
      if (answer.never) return;
      if (answer.status === 200) got.push(JSON.parse(Buffer.concat(parts).toString()) as ScanReport);
      r.writeHead(answer.status, answer.headers).end(answer.body);
    });
  });
  await new Promise<void>((r) => { farend.listen(0, '127.0.0.1', r); });
  address = `http://127.0.0.1:${(farend.address() as AddressInfo).port}`;
  folder = mkdtempSync(join(tmpdir(), 'farend-helper-'));
  answer = { status: 200, body: '{"ok":true}' };
  [said, looks, got, networks, around, ahead, stop] = [[], [], [], [network('10.20.0.0/24')], HOME, 0, new AbortController()];
  find = async () => report();
  const clock = Date.now.bind(Date);
  vi.spyOn(Date, 'now').mockImplementation(() => clock() + ahead);
});
afterEach(async () => {
  stop.abort();
  vi.restoreAllMocks();
  farend.closeAllConnections();
  await new Promise((r) => { farend.close(r); });
  rmSync(folder, { recursive: true, force: true });
});

const run = (args: string[] = [], change: Partial<Tools> = {}): Promise<number> => {
  const scanner: Tools['scanner'] = {
    listNetworks: async () => networks,
    placeNow: async (last: Look | null, targets: string[]) => (last ? placeOf(last, { vantage: { ...vantage(), targets }, hosts: around }) : 'unsure'),
    runScan: async (options) => { looks.push({ options, sent: 0 }); return find(options); },
  };
  const note = (line: string): number => said.push(line);
  return runHelper(['--server', address, '--token', TOKEN, ...args], {}, { scanner, say: note, log: note, signal: stop.signal, retries: [1, 1], minute: 4, folder, ...change });
};
const soon = (what: () => void): Promise<void> => vi.waitFor(what, { timeout: 5000, interval: 2 });
const moreLooks = (): Promise<void> => { const n = looks.length; return soon(() => expect(looks.length).toBeGreaterThan(n + 1)); };
const files = (): string[] => readdirSync(folder);
const away = (line: string): boolean => line.startsWith('This computer isn’t on the network this helper looks after');

describe('a helper that is carried about', () => {
  it('leaves a cafe alone, says so once, and carries on when it is back', async () => {
    const going = run(['--every', '5']);
    await soon(() => expect(got).toHaveLength(1));
    around = CAFE;
    await soon(() => expect(said.some(away)).toBe(true));
    const before = looks.length;
    await new Promise((r) => { setTimeout(r, 300); });
    expect([looks.length, got.length, said.filter(away).length]).toEqual([before, before, 1]);
    around = HOME;
    await soon(() => expect(got.length).toBeGreaterThan(before));
    stop.abort();
    expect(await going).toBe(0);
  });

  it('notices within a quarter of an hour that it is back, even if it only looks once a day', async () => {
    await run(['--once']);
    around = CAFE;
    void run(['--every', '1440'], { minute: 10 });
    await soon(() => expect(said.some(away)).toBe(true));
    around = HOME;
    await soon(() => expect(got).toHaveLength(2));
  });

  it('sends nothing when a place only turns out to be another one once it has been looked at', async () => {
    expect(await run(['--once'])).toBe(0);
    find = async () => { around = CAFE; return report(); };
    around = [NEW_ROUTER, at(20)]; // all that a glance shows, and it could be home with a new router
    expect(await run(['--once'])).toBe(1);
    expect([looks.length, got.length, away(said.at(-1)!)]).toEqual([2, 1, true]);
  });

  it('looks only once at another place that a glance can’t tell from its own', async () => {
    await run(['--once']);
    around = [NEW_ROUTER, at(20)];
    find = async () => ({ ...report(), hosts: [NEW_ROUTER, ...CAFE.slice(1)] });
    void run(['--every', '5']);
    await soon(() => expect(said.some(away)).toBe(true));
    await new Promise((r) => { setTimeout(r, 300); });
    expect([looks.length, got.length]).toEqual([2, 1]);
  });

  it('knows its own network again after a restart, with a new router and whatever was off last time', async () => {
    expect(await run(['--once'])).toBe(0);
    around = [at(1)]; // late at night
    expect(await run(['--once'])).toBe(0);
    around = [NEW_ROUTER, ...HOME.slice(1)];
    expect(await run(['--once'])).toBe(0);
    around = CAFE;
    expect(await run(['--once'])).toBe(1);
    expect(got).toHaveLength(3);
  });

  it('expects nothing of what was already off', async () => {
    await run(['--once']);
    around = [at(1)];
    await run(['--once']);
    around = [NEW_ROUTER, at(20), ...CAFE.slice(2, 4)]; // the rest hasn't been switched on yet
    expect(await run(['--once'])).toBe(0);
  });

  it('says what to do if it was moved on purpose, and that works', async () => {
    await run(['--once']);
    around = CAFE;
    await run(['--once']);
    const [note] = files().map((f) => join(folder, f));
    expect(said.at(-1)).toBe(`This computer isn’t on the network this helper looks after, so nothing was sent to Farend. If you moved it on purpose, delete ${note} and start it again.`);
    rmSync(note);
    expect(await run(['--once'])).toBe(0);
  });

  it('starts afresh when it is started with something else', async () => {
    await run(['--once']);
    around = CAFE;
    for (const other of [['--targets', '10.20.0.0/25'], ['--token', `far_${'u'.repeat(43)}`], ['--server', `${address}/farend`]]) expect(await run(['--once', ...other]), other[0]).toBe(0);
    expect(files()).toHaveLength(4);
  });

  it('keeps no secrets in its note, and keeps the note to itself', async () => {
    around = [...HOME, at(70, { mac: 'da:00:5e:00:53:11', privateMac: true, name: 'Kims-phone' })];
    await run(['--once']);
    const [note] = files().map((f) => join(folder, f));
    const text = readFileSync(note, 'utf8');
    for (const secret of [TOKEN, 'da:00:5e', 'Kim', 'shop-pi']) expect(note + text).not.toContain(secret);
    expect(statSync(note).mode & 0o777).toBe(0o600);
  });

  it('remembers for as long as it runs when it can’t leave a note', async () => {
    for (const change of [{ folder: undefined }, { folder: join(folder, 'missing') }]) {
      [stop, around, said, got] = [new AbortController(), HOME, [], []];
      const going = run(['--every', '5'], change);
      await soon(() => expect(got).toHaveLength(1));
      around = CAFE;
      await soon(() => expect(said.find(away)).toMatch(/If you moved it on purpose, start it again\.$/));
      stop.abort();
      expect(await going).toBe(0);
    }
  });

  it('takes a damaged note for none', async () => {
    await run(['--once']);
    const [note] = files().map((f) => join(folder, f));
    around = CAFE;
    for (const text of ['', '{"hosts":[{}]}']) {
      writeFileSync(note, text);
      expect(await run(['--once'])).toBe(0);
    }
  });
});

describe('a helper that has to wait for a network', () => {
  const waits = 'This computer isn’t on a network that can be looked at. Connect it to one, or say where to look with --targets. The helper will check again in a minute.';

  it('looks at nothing while the only address is one this computer made up', async () => {
    networks = [network('169.254.0.0/16', { gateway: '', type: 'other' })];
    void run();
    await soon(() => expect(said).toContain(waits));
    networks = [network('10.20.0.0/24')];
    await soon(() => expect(got).toHaveLength(1));
    expect(looks.map((l) => l.options.targets)).toEqual([['10.20.0.0/24']]);
  });

  it('doesn’t take a VPN or a network of containers for the one to look at', async () => {
    networks = [network('10.90.0.0/24', { type: 'vpn' }), network('172.17.0.0/16', { type: 'virtual', gateway: '', suggested: false })];
    expect(await run(['--once'])).toBe(1);
    expect(looks).toEqual([]);
    networks = [network('10.90.0.0/24', { type: 'vpn' }), network('10.20.0.0/24', { type: 'virtual', suggested: false })]; // a virtual machine's switch, with the real network on it
    expect(await run(['--once'])).toBe(0);
    expect(looks[0].options.targets).toEqual(['10.20.0.0/24']);
  });

  it('waits when it was told where to look, too', async () => {
    networks = [network('169.254.0.0/16', { gateway: '', type: 'other' })];
    expect(await run(['--targets', '10.60.0.0/24', '--once'])).toBe(1);
    expect([looks.length, said]).toEqual([0, ['This computer isn’t on a network. Connect it to one.']]);
    networks = [network('10.90.0.0/24', { type: 'vpn' })];
    expect(await run(['--targets', '10.60.0.0/24', '--once'])).toBe(0);
  });
});

describe('a helper on a computer that sleeps, or has the wrong time', () => {
  /** A look that goes on until something stops it. */
  const endless = (o: ScanOptions): Promise<ScanReport> => new Promise((_, no) => { o.signal!.addEventListener('abort', () => no(o.signal!.reason)); });
  const spoilt = 'The computer slept, or its clock was changed, in the middle of a look. Nothing from it was sent. The helper will look again in a minute.';

  it('looks when it is due, whichever way the clock was moved in between', async () => {
    void run(['--every', '5']);
    for (const jump of [-8 * HOUR, 0, 400 * 24 * HOUR, 0]) {
      await moreLooks();
      ahead = jump;
    }
    await moreLooks();
  });

  it('looks soon after the computer wakes up, instead of waiting as long again', async () => {
    void run(['--every', '1440'], { minute: 60 });
    await soon(() => expect(got).toHaveLength(1));
    ahead = 26 * HOUR;
    await soon(() => expect(got).toHaveLength(2));
  });

  it('drops a look the computer slept through, and looks again', async () => {
    find = endless;
    void run();
    await soon(() => expect(looks).toHaveLength(1));
    ahead = 8 * HOUR;
    await soon(() => expect(looks[0].options.signal!.aborted).toBe(true));
    find = async () => report();
    await soon(() => expect(got).toHaveLength(1));
    expect(said.filter((l) => l === spoilt)).toHaveLength(1);
  });

  it('drops a look when the clock is put back meanwhile, rather than wait for that time to come round again', async () => {
    find = async (o) => { if (looks.length === 1) { ahead = -8 * HOUR; return endless(o); } return report(); };
    void run(['--every', '5']);
    await soon(() => expect(got.length).toBeGreaterThan(1));
    expect(said).toContain(spoilt);
  });

  it('doesn’t send yesterday’s look as if it were today’s', async () => {
    answer.never = true;
    void run();
    await soon(() => expect(looks[0]?.sent).toBe(1));
    [ahead, answer] = [8 * HOUR, { status: 200, body: '{"ok":true}' }];
    await soon(() => expect(got).toHaveLength(1));
    expect(looks.map((l) => l.sent)).toEqual([1, 1]);
  });

  it('gives up when it only had one try', async () => {
    find = endless;
    const going = run(['--once']);
    await soon(() => expect(looks).toHaveLength(1));
    ahead = 8 * HOUR;
    expect(await going).toBe(1);
    expect(said.at(-1)).toBe(spoilt.replace(' The helper will look again in a minute.', ''));
  });
});

describe('what a helper makes of each answer', () => {
  const refusal = (error: string, message: string): string => JSON.stringify({ error, message });
  const PAGE = '<!doctype html><h1>Welcome</h1>';
  /** Starts a new helper with this answer waiting for it. */
  const meet = async (status: number, body: string, headers = {}, args: string[] = [], packed?: Buffer): Promise<{ says: string; tries: number; ends: boolean }> => {
    answer = { status, body: packed ?? body, headers };
    let ends = false;
    const going = run(args).then((code) => { ends = true; return code; });
    await soon(() => expect(ends || looks.length > 1).toBe(true));
    const says = said[1].replace('Found 5 devices, but couldn’t tell Farend. ', '').replaceAll(address, 'http://nas:4870');
    if (ends) expect(await going).toBe(1);
    return { says, tries: looks[0].sent, ends };
  };
  const WRONG_PLACE = 'Something answered at http://nas:4870, but it doesn’t look like Farend. Check the address, and that nothing in between asks people to sign in first.';
  const NOT_RUNNING = 'Something answered at http://nas:4870, but it doesn’t look like Farend. If another web server stands in front of Farend, check that Farend itself is running.';
  const OTHER_VERSION = 'This helper and your Farend are different versions. Fetch the helper again from http://nas:4870/probe.mjs, then start it again.';
  const TOO_BIG = 'The report is 1 MB, which is too big to get through. If another web server stands in front of Farend, let it take up to 50 MB. Otherwise look at fewer addresses with --targets.';

  it.each([
    ['a page from something else', 200, PAGE, WRONG_PLACE],
    ['some other program', 200, '{}', WRONG_PLACE],
    ['a page to sign in at', 401, PAGE, WRONG_PLACE],
    ['a firewall', 403, PAGE, WRONG_PLACE],
    ['a program that has no such page', 404, '{"message":"Route POST:/api/probe/report not found","error":"Not Found","statusCode":404}', WRONG_PLACE],
    ['a token Farend doesn’t know', 401, refusal('signed-out', 'Farend doesn’t know this helper. Add it again to get a new token.'), 'Farend doesn’t know this helper. Add it again to get a new token.'],
    ['a Farend that expects other reports', 400, refusal('bad-request', '“wifiVia” is missing.'), OTHER_VERSION],
    ['a Farend that expects them some other way', 403, refusal('not-from-here', 'Reload the page and try again.'), OTHER_VERSION],
  ])('stops for %s, because it has to be started another way', async (_, status, body, says) => {
    expect(await meet(status, body)).toEqual({ says, tries: 1, ends: true });
  });

  it.each([
    ['a Farend that broke', 500, refusal('server-fault', 'Something went wrong inside Farend.'), 'Something went wrong inside Farend.'],
    ['a Farend that is being restarted', 503, refusal('offline', 'Farend is being stopped. Try again once it is running.'), 'Farend is being stopped. Try again once it is running.'],
    ['a web server with no Farend behind it', 502, PAGE, NOT_RUNNING],
    ['the same with nothing to say', 504, '', NOT_RUNNING],
  ])('tries again within the minute for %s', async (_, status, body, says) => {
    expect(await meet(status, body)).toEqual({ says, tries: 3, ends: false });
  });

  it.each([
    ['a site that is just being removed', 404, refusal('not-found', 'That site isn’t here. It may have been removed.'), 'That site isn’t here. It may have been removed.'],
    ['a site that can’t take it now', 409, refusal('too-many', 'This site is full.'), 'This site is full.'],
    ['a web server in front that takes little', 413, PAGE, TOO_BIG],
    ['more than Farend takes', 413, refusal('too-big', 'That is too big to send.'), TOO_BIG],
    ['a Farend that hears from it too often', 429, refusal('slow-down', 'This helper is reporting too often. Wait 5 minutes, then try again.'), 'This helper is reporting too often. Wait 5 minutes, then try again.'],
    ['a full disk', 507, refusal('disk-full', 'The disk is full, so that could not be saved.'), 'The disk is full, so that could not be saved.'],
  ])('leaves it until the next look for %s', async (_, status, body, says) => {
    expect(await meet(status, body)).toEqual({ says, tries: 1, ends: false });
  });

  it('tells a new address for Farend from a page to sign in at', async () => {
    const sent = async (location: string): Promise<string> => { [said, looks] = [[], []]; return (await meet(302, '', { location })).says; };
    expect(await sent('https://farend.example/api/probe/report')).toBe('http://nas:4870 sends visitors on to https://farend.example. Use that address for --server instead.');
    expect(await sent('https://login.example/?next=farend')).toBe('http://nas:4870 sends visitors on to https://login.example/?next=farend. If that is your Farend, use that address for --server. If it is a page to sign in at, the helper has to be let through without it.');
  });

  it.each([['br', brotliCompressSync], ['gzip', gzipSync]] as const)('never unpacks an answer (%s), because whatever answers there may be anybody', async (kind, pack) => {
    const asked: IncomingHttpHeaders[] = [];
    farend.prependListener('request', (q) => { asked.push(q.headers); });
    expect(await meet(401, '', { 'content-encoding': kind }, [], pack(refusal('signed-out', 'This was packed.')))).toEqual({ says: WRONG_PLACE, tries: 1, ends: true });
    expect(asked[0]['accept-encoding']).toBeUndefined();
  });

  it('stops listening to an answer that never ends', async () => {
    let sent = 0;
    farend.removeAllListeners('request');
    farend.on('request', (q, r) => {
      looks.at(-1)!.sent++;
      q.resume();
      r.writeHead(200, { 'content-type': 'application/json' });
      const more = (): void => { while (!r.destroyed && r.write('x'.repeat(65_536))) sent += 65_536; };
      r.on('drain', more).on('error', () => {});
      more();
    });
    expect((await meet(200, '')).says).toBe(WRONG_PLACE);
    expect(sent).toBeLessThan(20_000_000); // what was on its way already
  });

  it('notices a page of Farend’s in the address', async () => {
    const { says, ends } = await meet(403, refusal('not-from-here', 'Reload the page and try again.'), {}, ['--server', `${address}/sites/abc`]);
    expect([says, ends]).toEqual(['Farend is at http://nas:4870, not at http://nas:4870/sites/abc. Use the shorter address for --server.', true]);
  });

  it('rides out anything but a lost token once it has worked, even across a restart', async () => {
    await run(['--once']);
    answer = { status: 200, body: PAGE };
    const going = run(['--every', '5']);
    await moreLooks();
    answer = { status: 401, body: refusal('signed-out', 'Farend doesn’t know this helper.') };
    expect(await going).toBe(1);
  });
});

it('goes gently when it is told to', async () => {
  await run(['--once', '--gentle']);
  await run(['--once']);
  expect(looks.map((l) => l.options.speed)).toEqual(['gentle', 'normal']);
});
