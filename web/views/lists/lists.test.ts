import { describe, expect, it } from 'vitest';
import { between, fileName, rowsInView, sift, sortBy, tally } from './lists.ts';

describe('sifting', () => {
  const rows = [{ id: 'a', kind: 'camera', room: 'bar' }, { id: 'b', kind: 'camera', room: 'dock' }, { id: 'c', kind: 'till', room: 'bar' }];
  it('keeps what passes every filter, and says what each filter would leave on its own', () => {
    const { rows: left, but } = sift(rows, { kind: (r) => r.kind === 'camera', room: (r) => r.room === 'bar' });
    expect(left.map((r) => r.id)).toEqual(['a']);
    expect(tally(but.kind, (r) => r.kind)).toEqual(new Map([['camera', 1], ['till', 1]])); // both kinds in the bar
    expect(tally(but.room, (r) => r.room)).toEqual(new Map([['bar', 1], ['dock', 1]])); // both rooms with a camera
  });
  it('leaves out rows that miss two filters', () => {
    const { but } = sift(rows, { kind: (r) => r.kind === 'till', room: (r) => r.room === 'dock' });
    expect(but.kind.map((r) => r.id)).toEqual(['b']);
    expect(but.room.map((r) => r.id)).toEqual(['c']);
  });
});

describe('sorting', () => {
  const by = (list: (string | number | null)[], down = false) => sortBy(list.map((v) => ({ v })), (r) => r.v, down).map((r) => r.v);
  it('counts the way people do', () => {
    expect(by(['Port 10', 'port 9', 'Port 1'])).toEqual(['Port 1', 'port 9', 'Port 10']);
    expect(by(['10.20.0.117', '10.20.0.3', '10.20.0.20'])).toEqual(['10.20.0.3', '10.20.0.20', '10.20.0.117']);
    expect(by([1000, 100, 2500])).toEqual([100, 1000, 2500]);
  });
  it('puts empties last both ways', () => {
    expect(by(['b', '', 'a', null])).toEqual(['a', 'b', '', null]);
    expect(by(['b', '', 'a'], true)).toEqual(['b', 'a', '']);
    expect(by([null, 0, 5], true)).toEqual([5, 0, null]);
  });
});

describe('rows in view', () => {
  it('draws the screen and a little more', () => {
    const { from, to } = rowsInView(45 * 1000, 900, 45, 5000);
    expect(from).toBeLessThanOrEqual(1000 - 8);
    expect(to).toBeGreaterThanOrEqual(1020 + 8);
    expect(to - from).toBeLessThan(80);
  });
  it('stays inside the list at both ends', () => {
    expect(rowsInView(-300, 900, 45, 5000).from).toBe(0);
    expect(rowsInView(45 * 5000, 900, 45, 5000).to).toBe(5000);
    expect(rowsInView(1e9, 900, 45, 200)).toMatchObject({ to: 200 });
    expect(rowsInView(0, 900, 45, 0)).toEqual({ from: 0, to: 0 });
    expect(rowsInView(0, 900, 0, 5000).to).toBeLessThan(30); // before anything has been measured
  });
  it('draws a short list whole, wherever the page is', () => {
    expect(rowsInView(45 * 60, 900, 45, 150)).toEqual({ from: 0, to: 150 });
    expect(rowsInView(0, 900, 0, 47)).toEqual({ from: 0, to: 47 });
  });
  it('holds still for small movements', () => {
    expect(rowsInView(45 * 100, 900, 45, 5000)).toEqual(rowsInView(45 * 100 + 40, 900, 45, 5000));
  });
});

describe('holding Shift', () => {
  const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  it('takes everything between, either way', () => {
    expect(between(rows, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(between(rows, 'd', 'b')).toEqual(['b', 'c', 'd']);
  });
  it('takes just the one when there is nowhere to start from', () => {
    expect(between(rows, null, 'c')).toEqual(['c']);
    expect(between(rows, 'gone', 'c')).toEqual(['c']);
    expect(between(rows, 'a', 'gone')).toEqual([]);
  });
});

it('names files so any computer can save them', () => {
  expect(fileName('Saltbush Brewing', '-devices.csv')).toBe('saltbush-brewing-devices.csv');
  expect([fileName('Café Zoë / Bar #2', '.farend.json'), fileName('../../etc', '.csv'), fileName('東京', '.csv')]).toEqual(['cafe-zoe-bar-2.farend.json', 'etc.csv', 'site.csv']);
});
