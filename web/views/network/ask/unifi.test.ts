import { describe, expect, it } from 'vitest';
import { NewCredential } from '../../../../shared/schema.ts';
import { freshName, tidyConsole, tidyKey } from './unifi.ts';

const KEY = 'kP3xQ9vT1mZ7wB5nR8cL2dF6gH4jS0aY'; // made up
const address = (typed: string): string => { const { value, problem } = tidyConsole(typed); return problem ? `no: ${problem}` : value; };

describe('the console’s address', () => {
  it.each([
    ['192.0.2.1', '192.0.2.1'],
    ['  192.0.2.1\n', '192.0.2.1'],
    ['https://192.0.2.1', '192.0.2.1'],
    ['http://192.0.2.1/', '192.0.2.1'],
    ['https://192.0.2.1/network/default/dashboard', '192.0.2.1'],
    ['https://192.0.2.1:443/login?redirect=%2Fnetwork', '192.0.2.1'],
    ['http://192.0.2.1:80', '192.0.2.1'],
    ['https://unifi.local/network/default/integrations#keys', 'unifi.local'],
    ['UniFi', 'unifi'],
    ['unifi.localdomain.', 'unifi.localdomain'],
    ['https://192.0.2.1:11443/', '192.0.2.1:11443'],
    ['192.0.2.1:8443', '192.0.2.1:8443'],
    ['192.0.2.001', '192.0.2.1'],
    ['192.0.2.1/24', '192.0.2.1'],
    ['“192.0.2.1”', '192.0.2.1'],
    ['<https://192.0.2.1>', '192.0.2.1'],
    ['\u200b192.0.2.1\ufeff', '192.0.2.1'],
    ['https://ada:secret@192.0.2.1/', '192.0.2.1'],
    ['//192.0.2.1', '192.0.2.1'],
    ['192.0.2.1:', '192.0.2.1'],
    ['2001:db8::1', '[2001:db8::1]'],
    ['https://[2001:DB8::1]:11443/network', '[2001:db8::1]:11443'],
    ['konsole-küche.local', 'konsole-küche.local'],
  ])('reads %j as %s', (typed, wanted) => { expect(address(typed)).toBe(wanted); });

  it.each([
    ['', /^no: Type the console’s address/],
    ['   ', /^no: Type the console’s address/],
    ['192.0.2', /four numbers/],
    ['192.0.2.', /four numbers/],
    ['192.0.2.1.1', /four numbers/],
    ['192.0.2.300', /300 can’t be right/],
    ['192.0.2.1:99999', /99999 isn’t a port/],
    ['192.0.2.1:0', /0 isn’t a port/],
    ['my console', /doesn’t look like an address/],
    ['https://', /doesn’t look like an address/],
    ['-unifi-', /doesn’t look like an address/],
    ['[nonsense]', /doesn’t look like an address/],
    ['https://unifi.ui.com/consoles/ABC123/network/default/dashboard', /Ubiquiti’s website/],
    ['unifi.ui.com', /Ubiquiti’s website/],
    [KEY, /looks like the key/],
  ])('says what is wrong with %j', (typed, why) => { expect(address(typed)).toMatch(why); });

  it('never changes one it has already tidied', () => {
    for (const x of ['192.0.2.1', 'unifi.local', '192.0.2.1:11443', '[2001:db8::1]', '[2001:db8::1]:11443']) expect(address(address(x))).toBe(x);
  });
  it('gives the server something it accepts', () => {
    expect(NewCredential.safeParse({ type: 'unifi', name: 'UniFi console', address: address('https://192.0.2.1/network'), apiKey: tidyKey(KEY).value, allowSelfSigned: true }).success).toBe(true);
  });
});

describe('the key', () => {
  it.each([KEY, ` ${KEY} \n`, `"${KEY}"`, `X-API-KEY: ${KEY}`, `x-api-key=${KEY}`, `${KEY.slice(0, 16)}\n${KEY.slice(16)}`, `\u200b${KEY}`, `API_KEY="${KEY}"`])('is found in %j', (typed) => {
    expect(tidyKey(typed)).toEqual({ value: KEY, problem: '', warning: '' });
  });
  it.each([
    ['', /Paste the key/],
    ['••••••••••••aY0', /hidden/],
    ['kP3x************S0aY', /hidden/],
    ['kP3x…S0aY', /hidden/],
    ['https://192.0.2.1', /looks like an address/],
    ['192.0.2.1', /looks like an address/],
    ['kP3', /too short/],
    ['k'.repeat(401), /too long/],
    ['ключ-от-консоли', /never has/],
  ])('says what is wrong with %j', (typed, why) => { expect(tidyKey(typed).problem).toMatch(why); });
  it('asks for a second look at one that is on the short side, but lets it through', () => {
    expect(tidyKey('kP3xQ9vT1mZ7')).toEqual({ value: 'kP3xQ9vT1mZ7', problem: '', warning: expect.stringMatching(/usually longer/) });
  });
});

it('names a second one apart from the first', () => {
  expect(freshName('UniFi console', [])).toBe('UniFi console');
  expect(freshName('UniFi console', ['unifi console', 'Switches'])).toBe('UniFi console 2');
  expect(freshName('UniFi console', ['UniFi console', ' UniFi console 2 '])).toBe('UniFi console 3');
});
