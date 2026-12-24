// Everything that gets drawn for one version of the site, collected while the racks and devices are built.
import { InstancedBufferAttribute, InstancedBufferGeometry, type BufferGeometry } from 'three';
import type { PortKind } from '../../../shared/schema.ts';
import type { Ink } from '../print.ts';
import type { V3 } from '../vec.ts';
import { jackModel, punchedBack } from './jacks.ts';
import { plugModel, type PlugKind } from './plugs.ts';
import { STEEL } from '../palette.ts';
import { Solid, bytes } from './solid.ts';

/** One copy of a repeated part. */
export type Copy = {
  at: V3;
  /** 1 faces the room, -1 the wall. */
  turn: 1 | -1;
  /** True when it is mounted upside down. */
  flip: boolean;
  /** Stretch across and up. */
  sx: number; sy: number;
  object: number;
  tint: string;
  /** Which end of its cable a plug is on: 0 for a, 1 for b. */
  end: 0 | 1;
};

/** A port light or a status lamp. */
export type Lamp = { at: V3; turn: 1 | -1; w: number; h: number; object: number; deviceId: string; /** null for the lamp of the device itself. */ portId: string | null };

/** Something to draw: in full, and a lighter version for when it is far away or only throwing a shadow. */
export type Shape = { near: BufferGeometry; far: BufferGeometry };

export type PartName = `jack:${PortKind}` | `plug:${PlugKind}` | 'punched' | 'bolt' | 'flag';

/** A pan-head bolt in its cup washer. */
function bolt(s: Solid): void {
  s.coat({ ...STEEL.plastic, color: '#101314', rough: 0.5 }).loft([{ z: 0, w: 13, h: 13 }, { z: 0.9, w: 12.4, h: 12.4 }, { z: 1.2, w: 10, h: 10 }], 18, { end: true });
  s.coat(STEEL.screw).loft([{ z: 0.8, w: 9.6, h: 9.6 }, { z: 2.4, w: 9.4, h: 9.4 }, { z: 3.4, w: 7.4, h: 7.4 }, { z: 3.8, w: 4.6, h: 4.6 }], 18, { end: true });
  s.coat({ ...STEEL.hole, color: '#2a2e30' }).box([-2.5, -0.5, 3.4], [2.5, 0.5, 3.92], { bevel: 0.05, skip: ['back'] }).box([-0.5, -2.5, 3.4], [0.5, 2.5, 3.92], { bevel: 0.05, skip: ['back'] });
}
/** A sticker folded round a cable with the ends pressed together: one millimetre each way, so it can be stretched to fit its words. */
const flag = (s: Solid): void => { s.coat(STEEL.tape).box([-0.5, -0.5, 0], [0.5, 0.5, 0.4], { bevel: 0 }); };

function model(name: PartName, light: boolean): Solid {
  const s = new Solid(light);
  const [group, kind] = name.split(':');
  if (group === 'jack') jackModel(s, kind as PortKind);
  else if (group === 'plug') plugModel(s, kind as PlugKind);
  else if (name === 'punched') punchedBack(s);
  else if (name === 'bolt') bolt(s);
  else flag(s);
  return s;
}
/** Models never change, so each is worked out once and copied into every scene. */
const models = new Map<PartName, Shape & { edges: number[] }>();
function known(name: PartName): Shape & { edges: number[] } {
  let m = models.get(name);
  if (!m) { const full = model(name, false); m = { near: full.geometry(), far: model(name, true).geometry(), edges: full.edges }; models.set(name, m); }
  return m;
}
export const partModel = (name: PartName, light = false): BufferGeometry => known(name)[light ? 'far' : 'near'];
/** The edges that light up when equipment turns to glass: start, end, object and strength, eight numbers each. */
export const partEdges = (name: PartName): number[] => known(name).edges;

export class Parts {
  readonly solid = new Solid();
  readonly ink: Ink;
  readonly copies = new Map<PartName, Copy[]>();
  readonly lamps: Lamp[] = [];
  constructor(ink: Ink) { this.ink = ink; }

  repeat(name: PartName, c: Partial<Copy> & Pick<Copy, 'at' | 'object'>): void {
    const list = this.copies.get(name);
    const full: Copy = { turn: 1, flip: false, sx: 1, sy: 1, tint: '#ffffff', end: 0, ...c };
    if (list) list.push(full); else this.copies.set(name, [full]);
  }
}

/** One draw call for every copy of a part. */
export function copiesOf(name: PartName, copies: Copy[]): Shape {
  const n = copies.length;
  const [at, turn, object, tint] = [new Float32Array(n * 3), new Float32Array(n * 4), new Float32Array(n), new Uint8Array(n * 4)];
  copies.forEach((c, i) => {
    at.set(c.at, i * 3);
    turn.set([c.turn, c.flip ? -1 : 1, c.sx, c.sy], i * 4);
    object[i] = c.object;
    tint.set([...bytes(c.tint), c.end * 255], i * 4);
  });
  const each = { iAt: new InstancedBufferAttribute(at, 3), iTurn: new InstancedBufferAttribute(turn, 4), iObj: new InstancedBufferAttribute(object, 1), iTint: new InstancedBufferAttribute(tint, 4, true) };
  const shape = (from: BufferGeometry): InstancedBufferGeometry => {
    const g = new InstancedBufferGeometry();
    for (const key of ['position', 'normal', 'uv', 'aCol', 'aMat']) g.setAttribute(key, from.getAttribute(key).clone());
    g.setIndex(from.getIndex()?.clone() ?? null);
    for (const [key, values] of Object.entries(each)) g.setAttribute(key, values);
    g.instanceCount = n;
    return g;
  };
  return { near: shape(known(name).near), far: shape(known(name).far) };
}
