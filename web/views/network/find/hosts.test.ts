import { describe, expect, it } from 'vitest';
import { AT, device, host, live, mac, siteOf } from '../../../../shared/live/test-kit.ts';
import type { Host } from '../../../../shared/schema.ts';
import { FILTERS, countFilters, elsewhere, foundRows, only, searchRows, seenWords, tallyOf, type Filter } from './hosts.ts';

const YESTERDAY = '2026-12-22T01:00:00.000Z';
const TILL = host({ mac: mac(1), ips: ['10.20.0.131'], name: 'till-1.sbc.local', kind: 'till', maker: 'Epson' });
const CAMERA = host({ mac: mac(2), ips: ['10.20.0.9'], name: 'cam-dock', kind: 'camera', maker: 'Axis Communications', online: false, lastSeen: YESTERDAY, firstSeen: YESTERDAY });
const PRINTER = host({ mac: mac(3), ips: ['fe80::1', '10.20.0.77'], maker: 'Brother', model: 'HL-L6400DW', kind: 'printer' });
const PHONE = host({ mac: '02:11:22:33:44:55', ips: ['10.20.0.164'], name: 'Pixel-9', kind: 'mobile', privateMac: true, wifiVia: 'ap' });
const GONE_PHONE = host({ mac: '02:11:22:33:44:66', ips: ['10.20.0.165'], kind: 'mobile', privateMac: true, online: false, lastSeen: YESTERDAY, firstSeen: YESTERDAY });
const TV = host({ mac: mac(6), ips: ['10.20.0.200'], name: 'lobby-tv', kind: 'tv' });
const SITE = siteOf([device('till-1', 'till', { name: 'Till 1', mac: mac(1), asset: 'SBC-0012' }), device('cam', 'camera', { name: 'Dock camera', mac: mac(2) })]);
const LIVE = live({ hosts: [TILL, CAMERA, PRINTER, PHONE, GONE_PHONE, TV], hidden: [TV.key] });
const rows = foundRows(SITE, LIVE);
const names = (list: { name: string }[]): string[] => list.map((r) => r.name);

describe('rows for everything found', () => {
  it('names each one, and says what it is in the record', () => {
    expect(rows.map((r) => [r.name, r.device?.name ?? null, r.address])).toEqual([
      ['till-1', 'Till 1', '10.20.0.131'], ['cam-dock', 'Dock camera', '10.20.0.9'], ['Brother HL-L6400DW', null, '10.20.0.77'],
      ['Pixel-9', null, '10.20.0.164'], ['Phone or tablet at 10.20.0.165', null, '10.20.0.165'], ['lobby-tv', null, '10.20.0.200'],
    ]);
  });
  it('orders addresses the way people count, with nameless ones last', () => {
    const all = foundRows(SITE, live({ hosts: [TILL, CAMERA, host({ mac: mac(9) })] }));
    expect([...all].sort((a, b) => a.order - b.order).map((r) => r.address)).toEqual(['10.20.0.9', '10.20.0.131', '']);
  });
  it('says something was last seen when the scan that heard it finished, as the top of the page does', () => {
    const finishedAt = '2026-12-23T01:02:00.000Z';
    const scanned = { ...LIVE, lastScan: { id: 's', startedAt: AT, finishedAt, stages: [], advice: [], vantage: { machine: 'pc', networks: [], targets: [] } } };
    expect(foundRows(SITE, scanned).slice(0, 3).map((r) => r.seen)).toEqual([finishedAt, YESTERDAY, finishedAt]);
  });
  it('says when in words that stand on their own in a column', () => {
    const now = new Date(2026, 11, 23, 16, 30).getTime(); // a Wednesday
    const seen = (...at: [number, number, number, number?, number?]): string => seenWords(new Date(...at).toISOString(), now);
    expect([seen(2026, 11, 23, 16, 30), seen(2026, 11, 23, 16, 26), seen(2026, 11, 23, 9, 5)]).toEqual(['Just now', '4 minutes ago', '9:05 am']);
    expect([seen(2026, 11, 22, 16, 12), seen(2026, 11, 21, 13, 28), seen(2026, 4, 3), seen(2025, 8, 23)]).toEqual(['Yesterday at 4:12 pm', 'Monday at 1:28 pm', '3 May', '23 September 2025']);
  });
});

describe('filters', () => {
  const show = (f: Filter): string[] => names(only(rows, f));
  it('shows what each one says, and keeps hidden things out of the rest', () => {
    expect(show('all')).toEqual(['till-1', 'cam-dock', 'Brother HL-L6400DW', 'Pixel-9', 'Phone or tablet at 10.20.0.165']);
    expect(show('new')).toEqual(['Brother HL-L6400DW']);
    expect(show('quiet')).toEqual(['cam-dock']);
    expect(show('wifi')).toEqual(['Pixel-9']);
    expect(show('passing')).toEqual(['Pixel-9', 'Phone or tablet at 10.20.0.165']);
    expect(show('hidden')).toEqual(['lobby-tv']);
  });
  it('counts the same rows it shows', () => {
    const counts = countFilters(rows);
    for (const id of ['all', ...FILTERS.map((f) => f.id)] as const) expect(counts[id]).toBe(show(id).length);
  });
  it('does not call a container a passer-by, though its address is made up too', () => {
    const [row] = foundRows(SITE, live({ hosts: [host({ mac: 'da:00:5e:00:53:4a', ips: ['10.20.0.74'], name: 'recipes', privateMac: true, services: [{ port: 3000, proto: 'tcp', name: 'Web page', detail: 'Recipes' }] })] }));
    expect(row.passing).toBe(false);
  });
  it('does not call a phone someone wrote down a passer-by', () => {
    const [row] = foundRows(siteOf([device('boss', 'mobile', { mac: PHONE.mac })]), live({ hosts: [PHONE] }));
    expect(row.passing).toBe(false);
  });
});

describe('searching', () => {
  const look = (text: string): string[] => names(searchRows(SITE, LIVE, rows, text));
  it('looks through names, makers, models, kinds, addresses and the record', () => {
    expect(look('till')).toEqual(['till-1']);
    expect(look('hl-l6400')).toEqual(['Brother HL-L6400DW']);
    expect(look('dock camera')).toEqual(['cam-dock']);
    expect(look('10.20.0.77')).toEqual(['Brother HL-L6400DW']);
    expect(look('sbc-0012')).toEqual(['till-1']);
    expect(look('AXIS')).toEqual(['cam-dock']);
    expect(look('zzzz')).toEqual([]);
    expect(look('  ')).toEqual(names(rows));
  });
  it('finds a hardware address however it is written', () => {
    for (const text of ['00:00:5e:00:53:03', '00-00-5E-00-53-03', '0000.5e00.5303', '00005e005303', '53:03', '5303']) expect(look(text), text).toEqual(['Brother HL-L6400DW']);
  });
  it('puts an address someone typed in full ahead of ones that only start with it', () => {
    const hosts = [host({ mac: mac(7), ips: ['10.20.0.50'], name: 'fifty' }), host({ mac: mac(8), ips: ['10.20.0.5'], name: 'five' })];
    const two = live({ hosts });
    expect(names(searchRows(SITE, two, foundRows(SITE, two), '10.20.0.5'))).toEqual(['five', 'fifty']);
  });
  it('shows both when one thing in the record is here twice', () => {
    const twice = live({ hosts: [host({ mac: mac(4), ips: ['10.20.0.41'], name: 'laptop-wired' }), host({ mac: mac(5), ips: ['10.20.0.42'], name: 'laptop-wifi' })] });
    const site = siteOf([device('lap', 'computer', { name: 'Front office laptop', mac: mac(4), ip: '10.20.0.42' })]);
    const both = foundRows(site, twice).map((r) => ({ ...r, device: site.devices[0] }));
    expect(names(searchRows(site, twice, both, 'front office'))).toEqual(['laptop-wired', 'laptop-wifi']);
  });
  it('says where else to look when a filter leaves nothing of what was found', () => {
    const at = (text: string, f: Filter) => elsewhere(searchRows(SITE, LIVE, rows, text), f);
    expect(at('till', 'quiet')).toEqual({ filter: 'all', many: 1 });
    expect(at('lobby', 'all')).toEqual({ filter: 'hidden', many: 1 });
    expect(at('lobby', 'hidden')).toBeNull();
    expect(at('zzzz', 'quiet')).toBeNull();
  });
});

describe('what to say about a scan', () => {
  const scan = (hosts: Host[], startedAt = AT) => ({ ...LIVE, hosts, lastScan: { id: 's', startedAt, finishedAt: startedAt, stages: [], advice: [], vantage: { machine: 'pc', networks: [], targets: [] } } });
  it('counts what answered, and what answered for the first time', () => {
    const now = scan(LIVE.hosts);
    expect(tallyOf(foundRows(SITE, now), now)).toMatchObject({ answered: 4, first: 4, anyRecorded: true, allRecorded: false, counts: { new: 1, quiet: 1, passing: 2, hidden: 1 } });
  });
  it('counts what answered whether or not someone hid it, as the wires do', () => {
    const now = { ...scan([TILL, TV]), hidden: [TILL.key, TV.key] };
    expect(tallyOf(foundRows(SITE, now), now)).toMatchObject({ answered: 2, anyRecorded: true, allRecorded: false, counts: { all: 0, hidden: 2 } });
  });
  it('only says all of it is in the record when it is, gone quiet or not', () => {
    const all = (...hosts: Host[]): boolean => { const now = scan(hosts); return tallyOf(foundRows(SITE, now), now).allRecorded; };
    expect([all(TILL), all(TILL, CAMERA), all(TILL, GONE_PHONE), all(TILL, PHONE), all(TILL, TV)]).toEqual([true, true, true, false, false]);
  });
  it('does not call everything new on a very first scan', () => {
    const now = scan([TILL, PRINTER]);
    expect(tallyOf(foundRows(siteOf([]), now), now)).toMatchObject({ answered: 2, first: 0, anyRecorded: false });
  });
  it('leaves out what an earlier scan of other addresses found, and says how many that was', () => {
    const now = scan([TILL, { ...PRINTER, firstSeen: YESTERDAY, lastSeen: YESTERDAY }, CAMERA]);
    expect(tallyOf(foundRows(SITE, now), now)).toMatchObject({ answered: 1, earlier: 1 });
  });
  it('knows which quiet things nobody is watching', () => {
    const cam = (watch: boolean) => siteOf([device('cam', 'camera', { mac: mac(2), watch })]);
    const now = scan([TILL, CAMERA, GONE_PHONE]);
    expect([true, false].map((watch) => tallyOf(foundRows(cam(watch), now), now).quietUnwatched)).toEqual([0, 1]);
  });
  it('copes with nothing at all', () => {
    expect(tallyOf([], live({}))).toMatchObject({ answered: 0, first: 0, anyRecorded: false });
  });
});

describe('a very big network', () => {
  it('is sorted out and searched quickly', () => {
    const hosts = Array.from({ length: 5000 }, (_, i) => host({ mac: `02:00:5e:53:${[i >> 8, i & 255].map((n) => n.toString(16).padStart(2, '0')).join(':')}`, ips: [`10.20.${i >> 8}.${i & 255}`], name: `desk-${i}`, maker: 'Dell', kind: 'computer' }));
    const big = live({ hosts });
    const before = performance.now();
    const all = foundRows(SITE, big);
    countFilters(all);
    expect(names(searchRows(SITE, big, all, 'desk-4999'))).toEqual(['desk-4999']);
    expect(performance.now() - before).toBeLessThan(800);
  });
});
