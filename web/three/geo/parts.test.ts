import type { BufferGeometry, InstancedBufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { PORT_SIZE } from '../../../shared/faceplate.ts';
import type { PortKind } from '../../../shared/schema.ts';
import { insideOut } from './inside-out.ts';
import { copiesOf, partModel, type PartName } from './parts.ts';
import { REACH, plugFor, type PlugKind } from './plugs.ts';

const ports = Object.keys(PORT_SIZE) as PortKind[];
const plugs = Object.keys(REACH) as PlugKind[];
const names: PartName[] = [...ports.map((k): PartName => `jack:${k}`), ...plugs.map((k): PartName => `plug:${k}`), 'punched', 'bolt', 'flag'];

describe('sockets and plugs', () => {
  it('are solid shapes with nothing inside out', () => {
    for (const n of names) expect(insideOut(partModel(n)), n).toBe(0);
  });
  it('have a lighter version for far away, of the same size', () => {
    const sizeOf = (g: BufferGeometry): number[] => { g.computeBoundingBox(); const b = g.boundingBox!; return [...b.min.toArray(), ...b.max.toArray()]; };
    const weight = (g: BufferGeometry): number => g.getIndex()!.count / 3;
    for (const n of names) {
      const [full, light] = [partModel(n), partModel(n, true)];
      expect(insideOut(light), n).toBe(0);
      expect(weight(light), n).toBeLessThanOrEqual(weight(full));
      sizeOf(light).forEach((v, i) => expect(Math.abs(v - sizeOf(full)[i]), n).toBeLessThan(0.9));
    }
    // There can be hundreds of these in one picture.
    expect(weight(partModel('plug:rj45', true))).toBeLessThan(weight(partModel('plug:rj45')) / 6);
  });
  it('keep each jack inside its place on the face', () => {
    for (const k of ports) {
      const g = partModel(`jack:${k}`).clone();
      g.computeBoundingBox();
      const b = g.boundingBox!;
      const spare = k === 'coax' ? 1.6 : 0.3; // the hex nut of an aerial socket is a touch wider than its thread
      expect(b.max.x - b.min.x, k).toBeLessThanOrEqual(PORT_SIZE[k].w + 2 * spare);
      expect(b.max.y - b.min.y, k).toBeLessThanOrEqual(PORT_SIZE[k].h + 2 * spare);
    }
  });
  it('end each plug where its cable starts', () => {
    for (const k of plugs) {
      const g = partModel(`plug:${k}`).clone();
      g.computeBoundingBox();
      expect(g.boundingBox!.max.z, k).toBeGreaterThanOrEqual(REACH[k] - 2);
      expect(g.boundingBox!.max.z, k).toBeLessThanOrEqual(REACH[k] + 2.5);
    }
  });
  it('picks the right plug for the jack and the cable', () => {
    expect(plugFor('sfp', 'dac', false)).toBe('dac');
    expect(plugFor('sfp', 'fiber-single', false)).toBe('module');
    expect(plugFor('rj45', 'cat6', false)).toBe('rj45');
    expect(plugFor('rj45', 'cat6', true)).toBe('punched');
    expect(plugFor('inlet', 'power', false)).toBe('power');
  });
  it('draws every copy in one go', () => {
    const g = copiesOf('jack:rj45', [{ at: [1, 2, 3], turn: 1, flip: false, sx: 1, sy: 1, object: 4, tint: '#ffffff', end: 0 }, { at: [5, 2, 3], turn: -1, flip: true, sx: 1, sy: 1, object: 5, tint: '#000000', end: 1 }]);
    for (const shape of [g.near, g.far]) {
      expect((shape as InstancedBufferGeometry).instanceCount).toBe(2);
      expect([...(shape.getAttribute('iObj').array as Float32Array)]).toEqual([4, 5]);
    }
  });
});
