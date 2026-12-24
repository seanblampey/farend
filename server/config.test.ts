import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { StartProblem, checkNode, readConfig, type Trusts } from './config.ts';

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
    for (const fine of ['22.18.0', '22.24.0', '24.1.0']) expect(() => checkNode(fine)).not.toThrow();
    expect(pkg.engines.node).toBe('>=22.18 <23 || 24 || >=26.15.1');
  });
  it('can’t be one that nobody looks after any more', () => {
    for (const old of ['23.0.0', '23.11.1', '25.9.0']) expect(() => checkNode(old)).toThrow(`This computer has Node ${old}, which no longer gets security fixes. Get a newer one from https://nodejs.org, then try again.`);
  });
  it('can’t be one with a hole that lets strangers in, and says which to get', () => {
    for (const open of ['26.0.0', '26.4.1', '26.15.0', '27.0.0-alpha.0.3.0']) {
      expect(() => checkNode(open)).toThrow(`This computer has Node ${open}, which has a security hole that others on the network could use to break in. Get 26.15.1 or newer from https://nodejs.org, then try again.`);
    }
    for (const fine of ['24.12.0', '26.15.1', '26.16.0', '27.0.0-alpha.0.4.0', '27.0.0', '28.1.0']) expect(() => checkNode(fine)).not.toThrow();
  });
});
