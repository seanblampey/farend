import { describe, expect, it } from 'vitest';
import { faceplate, type PortBox } from './faceplate.ts';
import { makeGroup, makeTemplate } from './make.ts';
import { Template, type PortGroup } from './schema.ts';

const box = (groups: PortGroup[], p: Partial<Template> = {}) => makeTemplate({ id: 'x', maker: '', model: 'X', kind: 'switch', groups, ...p });
const jacks = (id: string, count: number, p: Partial<PortGroup> = {}) => makeGroup({ id, kind: 'rj45', count, ...p });
const touch = (a: PortBox, b: PortBox): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const lap = (boxes: PortBox[]): boolean => boxes.some((a, i) => boxes.slice(i + 1).some((b) => touch(a, b)));

describe('where sockets go on a face', () => {
  it('stands one socket above another when it is told how far down each one is', () => {
    const { front } = faceplate(box([
      makeGroup({ id: 'con', kind: 'console', count: 1, x: 40, y: 4, labels: ['Console'] }), jacks('mgmt', 1, { x: 40, y: 24, labels: ['Mgmt'] }), jacks('lan', 8, { x: 80 })]));
    const [con, mgmt, lan] = ['con-1', 'mgmt-1', 'lan-1'].map((id) => front.find((b) => b.id === id)!);
    expect([con.y, mgmt.y]).toEqual([4, 24]);
    expect(lan.y + lan.h / 2).toBeCloseTo(43.65 / 2, 5); // and the rest stay halfway up
    expect(lap(front)).toBe(false);
  });

  it('prints each name on the side with bare metal, and says how much there is', () => {
    const { front } = faceplate(box([jacks('a', 1, { x: 40, y: 8 }), jacks('b', 1, { x: 40, y: 22.4 })]));
    expect(front.map((b) => b.labelAt)).toEqual(['above', 'below']);
    expect(front[0].room).toBeCloseTo(8, 5);
    expect(front[1].room).toBeCloseTo(43.65 - 22.4 - 11.6, 5);
    // A single row in the middle has the same above and below, and names go above.
    const [plain] = faceplate(box([jacks('a', 8)])).front;
    expect([plain.labelAt, plain.room]).toEqual(['above', expect.closeTo((43.65 - 11.6) / 2, 5)]);
  });

  it('never prints two names on one strip of metal that only has room for one', () => {
    const face = (...groups: PortGroup[]) => faceplate(box(groups, { kind: 'storage', form: 'desktop', width: 170, height: 160, depth: 200 })).front;
    const usb = (y: number) => makeGroup({ id: 'usb', kind: 'usb', count: 1, x: 40, y, labels: ['USB'] });
    // The lower one has bare metal under it, so its name goes there.
    expect(face(jacks('com', 1, { x: 40, y: 3 }), usb(24)).map((b) => b.labelAt)).toEqual(['below', 'below']);
    // The upper one has some above it.
    const over = face(jacks('lan', 1, { x: 40, y: 7 }), usb(26), makeGroup({ id: 'more', kind: 'usb', count: 1, x: 40, y: 34 }));
    expect(over.map((b) => b.labelAt)).toEqual(['above', 'above', 'below']);
    // Neither has anywhere else: the network socket keeps the strip, and says how much of it is its own.
    const [sock, stick] = face(jacks('lan', 2, { rows: 2, x: 40, y: 3 }), usb(38), makeGroup({ id: 'more', kind: 'usb', count: 1, x: 40, y: 46 })).slice(1);
    expect([sock.labelAt, stick.labelAt]).toEqual(['below', 'above']);
    expect(sock.room).toBeCloseTo(7.4, 5);
    expect(sock.room + stick.room).toBeCloseTo(38 - 3 - 2 * 11.6 - 2.4, 5);
    // Of two alike, the one above its socket stays, so nobody reads "USB 1" as the name of the one under it.
    const column = face(jacks('lan', 2, { rows: 2, x: 40, y: 3 }), makeGroup({ id: 'usb', kind: 'usb', count: 3, rows: 3, x: 40, y: 34.2, prefix: 'USB ' }), makeGroup({ id: 'dc', kind: 'dc', count: 1, x: 42, y: 68 })).slice(2, 5);
    expect(column.map((b) => [b.label, b.labelAt, Math.round(b.room * 10) / 10])).toEqual([['USB 1', 'below', 0], ['USB 2', 'above', 7.4], ['USB 3', 'above', 7.4]]);
    // A strip with room for both is shared.
    const both = face(jacks('com', 1, { x: 40, y: 3 }), usb(34));
    expect(both.map((b) => [b.labelAt, Math.round(b.room * 10) / 10])).toEqual([['below', 9.1], ['above', 10.3]]);
    // One that only a name under the upper socket fits in goes to that one, whichever kinds they are.
    const slim = faceplate(box([makeGroup({ id: 'con', kind: 'usb', count: 1, x: 40, y: 5, labels: ['Console'] }), jacks('mgmt', 1, { x: 40, y: 17, labels: ['Mgmt'] })], { height: 32 })).front;
    expect(slim.map((b) => [b.labelAt, Math.round(b.room * 10) / 10])).toEqual([['below', 6.2], ['above', 0]]);
  });

  it('counts a strip with another socket in the middle of it as two', () => {
    const mid = makeGroup({ id: 'mid', kind: 'usb', count: 1, x: 40, y: 20, labels: ['Mid'] });
    const { front } = faceplate(box([jacks('top', 1, { x: 40, y: 3 }), mid, jacks('low', 1, { x: 40, y: 34 })], { kind: 'storage', form: 'desktop', width: 170, height: 48, depth: 200 }));
    expect(front.map((b) => [b.labelAt, Math.round(b.room * 10) / 10])).toEqual([['below', 5.4], ['below', 0.8], ['above', 7.4]]);
  });

  it('gives a tall column of jacks a gap for each number, when there is the height for it', () => {
    const tower = faceplate(box([jacks('lan', 5, { rows: 5 })], { form: 'desktop', width: 110, height: 184, depth: 110 })).front;
    expect(new Set(tower.map((b) => b.x)).size).toBe(1);
    expect(tower.every((b) => b.labelAt === 'above' && b.room >= 7)).toBe(true);
    // Three rows on a one-unit panel only just fit, so there is nowhere to print the ones in between.
    const tight = faceplate(box([jacks('p', 36, { rows: 3 })])).front;
    expect(lap(tight)).toBe(false);
    expect(tight.filter((b) => b.row === 1).every((b) => b.room < 3)).toBe(true);
  });

  it('never pushes a socket past the bottom edge', () => {
    const { front } = faceplate(box([jacks('a', 2, { rows: 2, x: 40, y: 30 })]));
    expect(Math.max(...front.map((b) => b.y + b.h))).toBeLessThan(43.651);
  });

  it('keeps the left end of rack gear clear for its name, for as long as its ports leave room', () => {
    const first = (n: number, p: Partial<Template> = {}) => Math.min(...faceplate(box([jacks('lan', n, { rows: 1 })], p)).front.map((b) => b.x));
    expect(first(8)).toBeGreaterThan(90);
    expect(first(28)).toBeLessThan(first(8));
    expect(first(28)).toBeGreaterThan(20);
    expect(first(8, { kind: 'patch-panel' })).toBeLessThan(90);
  });

  it('reads equipment saved before sockets could be placed up and down', () => {
    const { y: _gone, ...old } = jacks('lan', 4);
    expect(Template.parse({ ...box([]), groups: [old] }).groups[0].y).toBeNull();
  });
});
