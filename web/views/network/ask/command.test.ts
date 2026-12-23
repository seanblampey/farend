import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { readSettings } from '../../../../probe/helper.ts';
import { commandFor, commandParts, farendAddress, isOnlyHere, tidyFarend } from './command.ts';

const TOKEN = 'far_made-up_Token-that-is-43-characters-long000';
const address = (p: Partial<Parameters<typeof farendAddress>[0]>): string => farendAddress({ publicUrl: '', origin: 'http://localhost:4870', addresses: [], ...p });

describe('which address to hand out', () => {
  it('is the one an admin set, before anything else', () => {
    expect(address({ publicUrl: 'https://farend.example/closet/', origin: 'http://10.20.0.5:4870' })).toBe('https://farend.example/closet');
  });
  it('is how this page was opened, when others can use that too', () => {
    expect(address({ origin: 'http://10.20.0.5:4870', addresses: ['http://10.20.0.9:4870'] })).toBe('http://10.20.0.5:4870');
  });
  it('is one of the computer’s own when this page was opened on the computer itself', () => {
    expect(address({ addresses: ['http://10.20.0.5:4870', 'http://localhost:4870'] })).toBe('http://10.20.0.5:4870');
  });
  it('is the usual one when the page has no address of its own', () => {
    expect(address({ origin: 'null' })).toBe('http://localhost:4870');
    expect(address({ origin: 'file://', addresses: ['http://10.20.0.5:4870'] })).toBe('http://10.20.0.5:4870');
  });
  it('falls back to one that only works here, which is easy to notice', () => {
    expect(isOnlyHere(address({ addresses: ['http://localhost:4870'] }))).toBe(true);
  });
  it.each(['http://localhost:4870', 'http://farend.localhost', 'http://127.0.0.1:4870', 'http://127.8.0.1', 'http://[::1]:4870', 'http://0.0.0.0:4870'])('knows only this computer can use %s', (a) => expect(isOnlyHere(a)).toBe(true));
  it.each(['http://10.20.0.5:4870', 'https://farend.example', 'http://localhost.example', 'http://nas:4870', 'nonsense'])('knows others may use %s', (a) => expect(isOnlyHere(a)).toBe(false));
});

describe('an address typed by hand', () => {
  it.each([
    ['http://10.20.0.5:4870', 'http://10.20.0.5:4870'],
    [' 10.20.0.5:4870/ ', 'http://10.20.0.5:4870'],
    ['nas.local:4870', 'http://nas.local:4870'],
    ['https://farend.example/closet/', 'https://farend.example/closet'],
    ['http://10.20.0.5:4870/sites/s_abc/network?at=device.x', 'http://10.20.0.5:4870'],
    ['https://farend.example/closet/sites/s_abc', 'https://farend.example/closet'],
    ['http://10.20.0.5:4870/welcome', 'http://10.20.0.5:4870'],
    ['http://10.20.0.5:4870/sign-in?next=%2Fsettings', 'http://10.20.0.5:4870'],
    ['https://farend.example/server-room', 'https://farend.example/server-room'],
    ['http://localhost:4871/demo/sites/sample-brewery/network', 'http://localhost:4871'],
  ])('%s becomes %s', (typed, wanted) => expect(tidyFarend(typed)).toEqual({ value: wanted, problem: '' }));
  it.each(['', '  ', 'my computer', 'ftp://10.20.0.5', 'http://', 'http://ada:secret@10.20.0.5'])('says what is wrong with %j', (typed) => expect(tidyFarend(typed).problem).not.toBe(''));
});

describe('the command', () => {
  const o = { server: 'http://10.20.0.5:4870', token: TOKEN, every: 15 };
  it('fetches the helper and starts it, for Linux and Mac', () => {
    expect(commandFor('unix', o)).toBe(`curl -fsSL http://10.20.0.5:4870/probe.mjs -o farend-probe.mjs && node farend-probe.mjs --server http://10.20.0.5:4870 --token ${TOKEN} --every 15`);
  });
  it('does the same in the PowerShell that comes with Windows', () => {
    expect(commandFor('windows', o)).toBe(`Invoke-WebRequest http://10.20.0.5:4870/probe.mjs -OutFile farend-probe.mjs -UseBasicParsing; if ($?) { node farend-probe.mjs --server http://10.20.0.5:4870 --token ${TOKEN} --every 15 }`);
  });
  it.each(['unix', 'windows'] as const)('keeps every option beside its value when it has to be shown on more than one line (%s)', (system) => {
    const [fetchIt, start] = commandParts(system, o);
    expect([...fetchIt, ...start].join(' ')).toBe(commandFor(system, o));
    for (const piece of ['--server http://10.20.0.5:4870', `--token ${TOKEN}`]) expect(start).toContain(piece);
    expect(start[0]).toMatch(/node farend-probe\.mjs$/);
  });
  it('can look just once', () => {
    expect(commandFor('unix', { ...o, every: null })).toMatch(/ --once$/);
    expect(commandFor('windows', { ...o, every: null })).toMatch(/ --once \}$/);
  });
  it('quotes an address that a shell would trip over', () => {
    expect(commandFor('unix', { ...o, server: 'http://[2001:db8::5]:4870' })).toContain(`curl -fsSL 'http://[2001:db8::5]:4870/probe.mjs' -o`);
    expect(commandFor('windows', { ...o, server: "http://10.20.0.5:4870/it's" })).toContain(`'http://10.20.0.5:4870/it''s/probe.mjs'`);
  });
  // The shell splits it the way a real terminal would, with 'curl' and 'node' swapped for something harmless.
  it.skipIf(process.platform === 'win32').each([o, { ...o, every: null }, { ...o, server: 'http://[2001:db8::5]:4870' }, { ...o, server: "https://farend.example/it's; echo oops & $HOME" }])('means the same to the helper once a shell has read it: %j', (x) => {
    const said = execFileSync('sh', ['-c', `curl() { :; }; node() { for a in "$@"; do printf '%s\\n' "$a"; done; }; ${commandFor('unix', x)}`], { encoding: 'utf8' });
    const [file, ...args] = said.trimEnd().split('\n');
    expect(file).toBe('farend-probe.mjs');
    expect(args).toEqual(['--server', x.server, '--token', x.token, ...(x.every === null ? ['--once'] : ['--every', '15'])]);
    if (!x.server.includes(' ')) expect(readSettings(args, {})).toMatchObject({ server: x.server, token: TOKEN, every: 15, once: x.every === null });
  });
});
