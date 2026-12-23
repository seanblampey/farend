import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { StartProblem, checkNode, readConfig, type Trusts } from './config.ts';
import { countAs, isLocalName, isNearby, isPublicAddress, isThisComputer, tidyAddress } from './ip.ts';

const read = (env: Record<string, string>) => readConfig(env, '/somewhere');

describe('settings from the environment', () => {
  it('is safe with nothing set: this computer only, and nothing trusted', () => {
    expect(read({})).toEqual({ host: '127.0.0.1', port: 4870, dataDir: '/somewhere/data', allowPublic: false, trustProxy: false });
  });
  it('reads every setting, ignoring stray spaces', () => {
    expect(read({ FAREND_HOST: ' 0.0.0.0 ', FAREND_PORT: '80', FAREND_DATA: '/srv/farend', FAREND_ALLOW_PUBLIC: 'yes' }))
      .toMatchObject({ host: '0.0.0.0', port: 80, dataDir: '/srv/farend', allowPublic: true });
    expect(read({ FAREND_DATA: 'elsewhere' }).dataDir).toBe('/somewhere/elsewhere');
  });
  it('says plainly what is wrong with a bad one', () => {
    expect(() => read({ FAREND_PORT: 'eighty' })).toThrow('FAREND_PORT should be a number from 1 to 65535, but it is set to “eighty”.');
    expect(() => read({ FAREND_PORT: '70000' })).toThrow(StartProblem);
    expect(() => read({ FAREND_PORT: '-1' })).toThrow(StartProblem);
    expect(() => read({ FAREND_HOST: 'http://nas' })).toThrow('FAREND_HOST');
    expect(() => read({ FAREND_ALLOW_PUBLIC: 'maybe' })).toThrow('FAREND_ALLOW_PUBLIC');
    expect(() => read({ FAREND_TRUST_PROXY: '10.0.0.0/99' })).toThrow('FAREND_TRUST_PROXY');
    expect(() => read({ FAREND_TRUST_PROXY: 'nginx' })).toThrow('FAREND_TRUST_PROXY');
  });
  it('believes only the nearest proxy, and only when it is close by', () => {
    const trusts = read({ FAREND_TRUST_PROXY: '1' }).trustProxy as Trusts;
    expect([trusts('127.0.0.1', 0), trusts('::ffff:172.18.0.2', 0), trusts('10.20.0.9', 1), trusts('203.0.113.9', 0)]).toEqual([true, true, false, false]);
  });
  it('can be told exactly which proxy to believe', () => {
    const trusts = read({ FAREND_TRUST_PROXY: '10.20.0.5, 172.18.0.0/16, fd00::5' }).trustProxy as Trusts;
    expect([trusts('10.20.0.5', 0), trusts('172.18.4.4', 0), trusts('fd00::5', 0), trusts('10.20.0.6', 0), trusts('127.0.0.1', 0)]).toEqual([true, true, true, false, false]);
  });
});

describe('the Node it runs on', () => {
  it('has to be new enough, and says so when it isn’t', () => {
    for (const old of ['18.20.4', '20.19.0', '22.4.0', '22.17.9']) expect(() => checkNode(old)).toThrow(`It needs Node 22.18 or newer, and this computer has ${old}.`);
    for (const fine of ['22.18.0', '22.24.0', '23.0.0', '24.1.0']) expect(() => checkNode(fine)).not.toThrow();
    expect(pkg.engines.node).toBe('>=22.18');
  });
});

describe('addresses', () => {
  it('knows this computer however it is written', () => {
    expect(['127.0.0.1', '127.9.9.9', '::1', '::ffff:127.0.0.1'].every(isThisComputer)).toBe(true);
    expect(['10.0.0.1', '::ffff:10.0.0.1', '', undefined, 'localhost'].some((x) => isThisComputer(x))).toBe(false);
    expect(['localhost', 'LOCALHOST:4870', 'farend.localhost', '127.0.0.1:4870', '[::1]:4870'].every(isLocalName)).toBe(true);
    expect(['evil.example', 'localhost.evil.example', '10.20.0.5:4870', '127.0.0.1.evil.example', ''].some(isLocalName)).toBe(false);
  });
  it('tells private from public', () => {
    expect(['10.20.0.1', '172.31.0.1', '192.168.8.1', '169.254.1.1', '100.64.0.1', 'fe80::1%eth0', 'fd12::1'].every(isNearby)).toBe(true);
    expect(['203.0.113.7', '2001:db8::1', '172.32.0.1'].every(isPublicAddress)).toBe(true);
    expect(['10.20.0.1', 'unifi.example.com', ''].some(isPublicAddress)).toBe(false);
  });
  it('counts a whole IPv6 network as one caller', () => {
    expect(tidyAddress('::ffff:10.20.0.9')).toBe('10.20.0.9');
    expect(countAs('10.20.0.9')).toBe('10.20.0.9');
    expect(countAs('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(countAs('2001:0db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
    expect(countAs('::1')).toBe('0:0:0:0::/64');
  });
});
