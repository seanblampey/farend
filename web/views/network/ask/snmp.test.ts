import { describe, expect, it } from 'vitest';
import { NewCredential } from '../../../../shared/schema.ts';
import { AUTH_WORDS, NEW_SNMP, PRIV_WORDS, readSnmp, secretNote, tidySwitch, type SnmpForm } from './snmp.ts';

const form = (p: Partial<SnmpForm>): SnmpForm => ({ ...NEW_SNMP, name: 'Switches', ...p });
const v3 = (p: Partial<SnmpForm> = {}): SnmpForm => form({ way: 'v3', user: 'monitor', authKey: 'made-up-1', privKey: 'made-up-2', ...p });

describe('a read-only name', () => {
  it('is saved just as it was typed', () => {
    expect(readSnmp(form({ community: 'Salt Bush\n' }))).toEqual({ login: { type: 'snmp-community', name: 'Switches', community: 'Salt Bush' }, problems: {} });
  });
  it('is asked for when it is missing, and so is what to call it', () => {
    expect(readSnmp(form({ name: ' ', community: '  ' }))).toEqual({ login: null, problems: { name: expect.stringMatching(/name/), community: expect.stringMatching(/read-only name/) } });
  });
});

describe('a version 3 user', () => {
  it('takes a user and both passwords', () => {
    expect(readSnmp(v3({ user: ' monitor ' })).login).toEqual({ type: 'snmp-v3', name: 'Switches', user: 'monitor', authProtocol: 'sha', authKey: 'made-up-1', privProtocol: 'aes', privKey: 'made-up-2' });
  });
  it('says which password is missing or too short', () => {
    expect(readSnmp(v3({ user: '', authKey: '', privKey: 'short' })).problems).toEqual({ user: expect.any(String), authKey: expect.stringMatching(/^Type the password/), privKey: expect.stringMatching(/at least 8/) });
  });
  it('forgets passwords it has no use for', () => {
    expect(readSnmp(v3({ priv: 'none', privKey: 'left over' })).login).toMatchObject({ authKey: 'made-up-1', privProtocol: 'none', privKey: '' });
    expect(readSnmp(v3({ auth: 'none', authKey: 'x', privKey: 'x' })).login).toMatchObject({ authProtocol: 'none', authKey: '', privProtocol: 'none', privKey: '' });
  });
  it('offers everything the server takes, and nothing else', () => {
    for (const [auth] of AUTH_WORDS) for (const [priv] of PRIV_WORDS) expect(NewCredential.safeParse(readSnmp(v3({ auth, priv })).login).success).toBe(true);
    const [, options] = NewCredential.options;
    expect(AUTH_WORDS.map(([x]) => x).sort()).toEqual([...options.shape.authProtocol.options].sort());
    expect(PRIV_WORDS.map(([x]) => x).sort()).toEqual([...options.shape.privProtocol.options].sort());
  });
});

it('points out a stray space, and a name that needs no saving', () => {
  expect(secretNote('brewery ')).toMatch(/space at the end/);
  expect(secretNote(' brewery')).toMatch(/space at the start/);
  expect(secretNote('public')).toMatch(/already tries/);
  for (const fine of ['', ' ', 'brewery', 'salt bush', 'Public']) expect(secretNote(fine)).toBe('');
});

describe('a switch’s address typed by hand', () => {
  it.each([
    [' 10.20.0.2 ', '10.20.0.2'],
    ['10.20.0.2/24', '10.20.0.2'],
    ['core-switch.local.', 'core-switch.local'],
    ['10.20.0.2:1161', '10.20.0.2:1161'], // SNMP somewhere unusual, on purpose
    ['https://10.20.0.2/index.html', '10.20.0.2'],
    ['"https://10.20.0.2:8443/login?next=/"', '10.20.0.2'], // that port belongs to its web page
    ['http://[2001:db8::2]:8080/', '[2001:db8::2]'],
    ['2001:db8::2', '[2001:db8::2]'],
  ])('reads %j as %s', (typed, wanted) => { expect(tidySwitch(typed)).toEqual({ value: wanted, problem: '' }); });
  it.each([
    ['', /^Type the address of a switch/],
    ['  ', /^Type the address of a switch/],
    ['10.20.0', /four numbers/],
    ['10.20.0.300', /300 can’t be right/],
    ['the core switch', /doesn’t look like an address/],
    ['10.20.0.2:99999', /isn’t a port/],
  ])('says what is wrong with %j', (typed, why) => { expect(tidySwitch(typed).problem).toMatch(why); });
  it('never mentions a console', () => {
    for (const typed of ['', '10.20.0', '10.20.0.300', 'the core switch', '10.20.0.2:0']) expect(tidySwitch(typed).problem).not.toMatch(/console/);
  });
});
