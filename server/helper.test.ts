// The on-site helper, talking to a real Farend on 127.0.0.1 with a pretend scanner.
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScanError, type ScanOptions } from '../discovery/index.ts';
import { USAGE, readSettings, runHelper, type Tools } from '../probe/helper.ts';
import type { NetworkChoice, ScanReport, Site } from '../shared/schema.ts';
import { DAY, addSite, host, read, report, startKit, until, type Kit } from './testkit.ts';

let kit: Kit;
let site: Site;
let token: string;
let address: string;
let said: string[];
let asked: ScanOptions[];
let networks: NetworkChoice[];
let find: () => Promise<ScanReport>;
let stop: AbortController;
const others: Server[] = [];
const network = (cidr: string, suggested: boolean): NetworkChoice => ({ adapter: 'eth0', ip: '10.20.0.9', cidr, gateway: '', size: 254, type: 'wired', suggested });

beforeEach(async () => {
  kit = await startKit();
  site = await addSite(kit);
  token = (await kit.admin.call('addProbe', { id: site.id }, { body: { name: 'Pi in the cellar' } })).body.token;
  await kit.app.listen({ host: '127.0.0.1', port: 0 });
  address = `http://127.0.0.1:${(kit.app.server.address() as AddressInfo).port}`;
  [said, asked, networks, stop] = [[], [], [network('10.20.9.0/24', false), network('10.20.0.0/24', true)], new AbortController()];
  find = async () => report({ hosts: [host(1), host(2)] });
});
afterEach(async () => { stop.abort(); for (const s of others.splice(0)) { s.closeAllConnections(); s.close(); } await kit.close(); });

const run = (args: string[], env = {}): Promise<number> => {
  const scanner = { listNetworks: async () => networks, runScan: async (o: ScanOptions) => { asked.push(o); return find(); } } satisfies Tools['scanner'];
  const note = (line: string): number => said.push(line);
  return runHelper(args, env, { scanner, say: note, log: note, signal: stop.signal, retries: [2, 2], minute: 2 });
};
const other = async (answer: RequestListener): Promise<string> => {
  const s = createServer(answer);
  others.push(s);
  await new Promise<void>((r) => { s.listen(0, '127.0.0.1', r); });
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
};
const seen = async (): Promise<number> => (await read(kit.viewer, site.id)).live.hosts.length;

describe('the on-site helper', () => {
  it('looks at the network it is on and tells Farend', async () => {
    expect(await run(['--server', address, '--token', token, '--once'])).toBe(0);
    expect(asked[0]).toMatchObject({ targets: ['10.20.0.0/24'], credentials: [], allowPublic: false });
    expect(said).toEqual(['Looking at 10.20.0.0/24.', 'Found 2 devices and told Farend.']);
    expect(await seen()).toBe(2);
  });

  it('takes its token from the environment, and looks where it is told', async () => {
    expect(await run([`--server=${address}/`, '--targets', '10.20.1.0/24, 10.20.2.5', '--once'], { FAREND_PROBE_TOKEN: token })).toBe(0);
    expect(asked[0].targets).toEqual(['10.20.1.0/24', '10.20.2.5']);
    expect(said.join()).not.toContain(token);
  });

  it('notes what went wrong inside a look, without filling the log, and still sends what it found', async () => {
    const usual = find;
    find = async () => { for (let i = 1; i <= 500; i++) asked.at(-1)?.onProblem?.('switches', new Error(`odd reply ${i}`)); return usual(); };
    expect(await run(['--server', address, '--token', token, '--once'])).toBe(0);
    expect(said.slice(1, 3)).toEqual(['Part of that look went wrong, at “switches”: odd reply 1', 'Part of that look went wrong, at “switches”: odd reply 2']);
    expect(said.length).toBeLessThan(10);
    expect(said.at(-1)).toBe('Found 2 devices and told Farend.');
  });

  it('stops with a clear reason when its token no longer works', async () => {
    expect(await run(['--server', address, '--token', `far_${'x'.repeat(43)}`])).toBe(1);
    expect(said.at(-1)).toMatch(/^Farend doesn’t know this helper\./);
  });

  it('keeps trying when Farend can’t be reached, and says so', async () => {
    const closed = await other(() => {});
    others.pop()?.close();
    expect(await run(['--server', closed, '--token', token, '--once'])).toBe(1);
    expect(said.slice(1)).toEqual(Array(3).fill(`Found 2 devices, but couldn’t tell Farend. Nothing answered at ${closed}. Check that Farend is running and that this computer can reach it.`));
  });

  it('notices the wrong address straight away, and never follows it elsewhere', async () => {
    let went = '';
    const elsewhere = await other((q, r) => { went = q.headers.authorization ?? 'nothing'; r.end('{}'); });
    expect(await run(['--server', await other((_, r) => r.writeHead(302, { location: `${elsewhere}/x` }).end()), '--token', token])).toBe(1);
    expect(said.at(-1)).toContain(`sends visitors on to ${elsewhere}/x`);
    expect(went).toBe('');
    expect(await run(['--server', await other((_, r) => r.writeHead(404).end('<h1>Printer</h1>')), '--token', token])).toBe(1);
    expect(said.at(-1)).toContain('doesn’t look like Farend');
  });

  it('rides out trouble once it has worked, but not a token that has been taken away', async () => {
    let trouble = '';
    const door = await other((q, r) => {
      if (trouble === 'portal') { r.writeHead(302, { location: 'http://portal.example/' }).end(); return; }
      if (trouble === 'proxy') { r.writeHead(502).end('<h1>Bad gateway</h1>'); return; }
      const parts: Buffer[] = [];
      q.on('data', (d: Buffer) => { parts.push(d); }).on('end', async () => {
        const x = await kit.app.inject({ method: 'POST', url: q.url, headers: { authorization: q.headers.authorization, 'content-type': 'application/json' }, payload: Buffer.concat(parts) });
        r.writeHead(x.statusCode).end(x.body);
      });
    });
    find = async () => { if (trouble === 'scan') throw new ScanError('Nowhere to look.'); if (trouble === 'fault') throw new Error('odd reply'); return report({ hosts: [host(1)] }); };
    const going = run(['--server', door, '--token', token, '--every', '5']);
    const says = async (what: string): Promise<void> => { said = []; await until(() => said.some((x) => x.includes(what))); };
    await says('Found 1 device and told Farend.');
    for (const [kind, message] of [['portal', 'sends visitors on to'], ['proxy', 'doesn’t look like Farend'], ['scan', 'Nowhere to look.'], ['fault', 'That look didn’t work: odd reply']]) {
      trouble = kind;
      await says(message);
      trouble = '';
      await says('told Farend.');
      kit.clock.pass(DAY); // so Farend itself doesn't mind being told this often
    }
    const [{ id: probeId }] = (await kit.editor.call('probes', { id: site.id })).body;
    await kit.admin.call('removeProbe', { id: site.id, probeId });
    expect(await going).toBe(1);
    expect(said.at(-1)).toMatch(/^Farend doesn’t know this helper\./);
  });

  it('waits for a network instead of giving up, unless it only had one try', async () => {
    networks = [];
    expect(await run(['--server', address, '--token', token, '--once'])).toBe(1);
    expect(said).toEqual(['This computer isn’t on a network that can be looked at. Connect it to one, or say where to look with --targets.']);
    const going = run(['--server', address, '--token', token]);
    await until(() => said.length > 3);
    networks = [network('10.20.0.0/24', false)]; // nothing suggested, so the first will do
    await until(() => said.at(-1) === 'Found 2 devices and told Farend.');
    stop.abort();
    expect(await going).toBe(0);
  });

  it('explains a range that is written wrongly', async () => {
    find = async () => { throw new ScanError('“10.0.0.0/99” isn’t a network.'); };
    expect(await run(['--server', address, '--token', token, '--targets', '10.0.0.0/99'])).toBe(1);
    expect(said.at(-1)).toBe('“10.0.0.0/99” isn’t a network.');
  });

  it('stops at once when asked, even in the middle of a look', async () => {
    find = () => new Promise((_, reject) => { stop.signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError'))); });
    const going = run(['--server', address, '--token', token]);
    await until(() => asked.length);
    stop.abort();
    expect(await going).toBe(0);
  });

  it('says what is missing', async () => {
    const why = async (...args: string[]): Promise<string> => { said = []; expect(await run(args)).toBe(1); return said.at(-1) ?? ''; };
    expect(await why()).toContain('Say where your Farend is with --server.');
    expect(await why('--server', address)).toMatch(/^The helper needs the token/);
    expect(await why('--server', address, '--token', 'short')).toMatch(/^The helper needs the token/);
    expect(await why('--server', 'ftp://x', '--token', token)).toMatch(/isn’t an address the helper can use/);
    expect(await why('--server', address, '--token', token, '--every', '1')).toContain('from 5 to 1440');
    expect(await why('--sever', address)).toContain('isn’t something the helper knows');
    expect(await run(['--server', address, '--token', token], { FAREND_ALLOW_PUBLIC: 'maybe' })).toBe(1);
    expect(said.at(-1)).toBe('FAREND_ALLOW_PUBLIC should be 1 for yes or 0 for no, but it is set to “maybe”.');
    expect(await run(['--help'])).toBe(0);
    expect(said.at(-1)).toBe(USAGE);
  });

  it('warns before sending over the internet in the open', async () => {
    const warned = async (server: string): Promise<boolean> => { said = []; stop = new AbortController(); find = async () => { stop.abort(); throw new Error('far enough'); }; await run(['--server', server, '--token', token, '--once']); return said.some((x) => x.startsWith('Take care')); };
    for (const open of ['http://farend.example.com', 'http://203.0.113.7:4870']) expect([open, await warned(open)]).toEqual([open, true]);
    for (const fine of ['https://farend.example.com', 'http://10.20.0.5:4870', 'nas:4870', 'http://nas.local:4870', 'http://[fd00::1]:4870']) expect([fine, await warned(fine)]).toEqual([fine, false]);
  });

  it('reads an address the way people say it', () => {
    const server = (text: string): string => readSettings(['--server', text, '--token', token], {}).server;
    expect([server('nas.local:4870'), server('HTTPS://Farend.example/closet/'), server('10.0.0.5')]).toEqual(['http://nas.local:4870', 'https://farend.example/closet', 'http://10.0.0.5']);
  });
});
