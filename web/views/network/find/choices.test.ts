import { describe, expect, it } from 'vitest';
import { planTargets } from '../../../../shared/addresses.ts';
import { emptyLive } from '../../../../shared/make.ts';
import { ScanRequest, type Credential, type NetworkChoice, type SiteLive, type Vantage } from '../../../../shared/schema.ts';
import { awayFrom, networkHint, networkName, optionWords, placeWords, requestFor, startWith } from './choices.ts';

const net = (cidr: string, p: Partial<NetworkChoice> = {}): NetworkChoice => ({ adapter: 'eth0', ip: cidr.replace(/\d+\/.*/, '10'), cidr, gateway: '', size: 254, type: 'wired', suggested: false, ...p });
const WIRED = net('10.20.0.0/24', { suggested: true });
const WIFI = net('10.30.0.0/24', { adapter: 'wlan0', type: 'wifi' });
const login = (id: string, createdAt: string): Credential => ({ id, name: id, type: 'snmp-community', siteId: null, hint: '', createdAt, lastUsedAt: null });
const OLD = login('old', '2026-12-01T00:00:00.000Z');
const NEW = login('new', '2026-12-23T09:00:00.000Z');

const scanned = (targets: string[], p: Partial<SiteLive> = {}, vantage: Partial<Vantage> = {}): SiteLive => ({
  ...emptyLive('site'),
  lastScan: {
    id: 'scan', startedAt: '2026-12-23T04:00:00.000Z', finishedAt: '2026-12-23T04:00:40.000Z', stages: [], advice: [],
    vantage: { machine: 'office-pc', networks: [{ adapter: 'eth0', ip: '10.20.0.10', cidr: '10.20.0.0/24', gateway: '' }], targets, ...vantage },
  },
  ...p,
});
const asked = (p: Partial<ScanRequest>): SiteLive['watch'] => ({ on: false, every: 15, request: { targets: ['10.20.0.0/24'], speed: 'normal', services: true, credentialIds: [], ...p } });

describe('what the scan form starts with', () => {
  it('ticks the scanner’s best guess the first time, with every saved login', () => {
    expect(startWith([WIRED, WIFI], [OLD, NEW], emptyLive('site'))).toEqual({ ticked: ['10.20.0.0/24'], typed: '', gentle: false, services: true, logins: ['old', 'new'] });
  });
  it('does not tick a best guess that is too big to scan', () => {
    expect(startWith([net('10.0.0.0/8', { suggested: true })], [], emptyLive('site')).ticked).toEqual([]);
  });
  it('remembers what was scanned last, putting anything not on the list in the box', () => {
    const c = startWith([WIRED, WIFI], [], scanned(['10.30.0.0/24', '10.99.0.10-50', '10.99.0.5']));
    expect([c.ticked, c.typed]).toEqual([['10.30.0.0/24'], '10.99.0.10-50, 10.99.0.5']);
  });
  it('remembers how it was scanned, and adds logins saved since', () => {
    const c = startWith([WIRED], [OLD, login('unticked', '2026-12-02T00:00:00.000Z'), NEW], scanned(['10.20.0.0/24'], { watch: asked({ speed: 'gentle', services: false, credentialIds: ['old', 'since-removed'] }) }));
    expect(c).toMatchObject({ gentle: true, services: false, logins: ['old', 'new'] });
  });
  it('starts from what was asked for when nothing has finished yet', () => {
    expect(startWith([WIRED, WIFI], [], { ...emptyLive('site'), watch: asked({ targets: ['10.30.0.0/24'] }) }).ticked).toEqual(['10.30.0.0/24']);
  });
  it('never asks for more logins than one scan can carry', () => {
    const many = Array.from({ length: 40 }, (_, i) => login(`l${i}`, OLD.createdAt));
    const request = requestFor(startWith([WIRED], many, emptyLive('site')), planTargets(['10.20.0.0/24']));
    expect(ScanRequest.safeParse(request).success).toBe(true);
  });
});

describe('noticing this computer is somewhere else', () => {
  it('chooses nothing by itself, and says where the last scan ran', () => {
    const live = scanned(['10.20.0.0/24'], { watch: asked({}) });
    expect(awayFrom([WIFI], live)).toEqual({ machine: 'office-pc', cidr: '10.20.0.0/24' });
    expect(startWith([{ ...WIFI, suggested: true }], [], live)).toMatchObject({ ticked: [], typed: '' });
  });
  it('is not bothered by a network that is reached through a router', () => {
    const live = scanned(['10.99.0.0/24']);
    expect(awayFrom([WIRED], live)).toBeNull();
    expect(startWith([WIRED], [], live)).toMatchObject({ ticked: [], typed: '10.99.0.0/24' });
  });
  it('says nothing when it can’t tell', () => {
    expect(awayFrom([], scanned(['10.20.0.0/24']))).toBeNull();
    expect(awayFrom([WIFI], emptyLive('site'))).toBeNull();
    expect(awayFrom([WIFI], scanned(['10.20.0.0/24'], {}, { networks: [] }))).toBeNull();
  });
});

describe('words for networks', () => {
  it('names them plainly, and says which adapter only when two look alike', () => {
    expect(networkName(WIRED)).toBe('Wired, 10.20.0.0/24');
    expect(networkHint(WIRED, [WIRED, WIFI])).toBe('254 addresses');
    expect(networkHint(WIRED, [WIRED, net('10.40.0.0/24', { adapter: 'eth1' })])).toBe('254 addresses, through eth0');
    expect(networkName(net('10.50.0.1/32', { adapter: 'wg0', type: 'other' }))).toBe('wg0, 10.50.0.1/32');
    expect(networkHint(net('10.50.0.1/32'), [])).toBe('1 address');
  });
  it('warns about the ones that won’t work well', () => {
    expect(networkHint(net('10.0.0.0/8'), [])).toMatch(/^16,777,214 addresses, which is too many/);
    expect(networkHint(net('169.254.0.0/16', { type: 'other' }), [])).toMatch(/little to find/);
  });
  it('sums up a closed form', () => {
    expect(placeWords(['10.20.0.0/24'], [WIRED])).toBe('Wired, 10.20.0.0/24');
    expect(placeWords(['10.20.0.0/24', '10.99.0.5'], [WIRED])).toBe('10.20.0.0/24 and 10.99.0.5');
    expect(placeWords([], [WIRED])).toBe('');
    const usual = startWith([WIRED], [], emptyLive('site'));
    expect(optionWords(usual)).toBe('');
    expect(optionWords({ ...usual, gentle: true, services: false, logins: ['a'] })).toBe('Going gently. Not looking for open doors. Asking switches with 1 saved login.');
  });
});
