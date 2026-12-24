// Holds the meshes for the version of the site on show, and swaps in a new version in one go so nothing ever flashes.
import { Mesh, Scene, type BufferGeometry, type ShaderMaterial } from 'three';
import { drawOnly, type Cables } from './geo/cables.ts';
import { copiesOf, type Parts, type Shape } from './geo/parts.ts';
import { lampMaterial, lampShape, type Lights } from './lamps.ts';
import { behind, caster, hard, ink, marked, type Kind } from './materials.ts';
import { edgeMesh, nightLook, type Night } from './night.ts';
import type { Shared } from './shared.ts';
import type { Box } from './vec.ts';

/** A shape that looks the same from any distance. */
const same = (g: BufferGeometry): Shape => ({ near: g, far: g });

/** With the lights on, what hangs in front is drawn first, so no time goes into shading what it hides. The wall comes last, at 0. */
const NEAREST: Record<Kind, number> = { flag: -4, cable: -3, merged: -2, repeated: -1 };

/** Everything made for one version of the site, or for the one loose cable that is being pulled out. */
class Set3D {
  private all: { mesh: Mesh; shape: Shape }[] = [];
  add(scene: Scene, shape: Shape, material: ShaderMaterial, order = 0): Mesh {
    // A mesh that is drawn in stretches wants its material as a list.
    const mesh = new Mesh<BufferGeometry, ShaderMaterial | ShaderMaterial[]>(shape.near, shape.near.groups.length ? [material] : material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    this.all.push({ mesh, shape });
    return mesh;
  }
  suit(full: boolean): void { for (const { mesh, shape } of this.all) mesh.geometry = full ? shape.near : shape.far; }
  clear(): void {
    for (const { mesh, shape } of this.all) { mesh.removeFromParent(); shape.near.dispose(); shape.far.dispose(); }
    this.all.length = 0;
  }
}

export class Stage {
  /** What is drawn with the lights on, what is drawn with them off, what throws shadows, and flat shapes for outlines. */
  readonly lit = new Scene();
  readonly glow = new Scene();
  readonly casters = new Scene();
  readonly marks = new Scene();
  readonly lamps: ShaderMaterial;
  readonly night: Night;
  lights: Lights | null = null;
  private solid: Record<Kind, { hard: ShaderMaterial; caster: ShaderMaterial; marked: ShaderMaterial }>;
  private print: ShaderMaterial;
  private behind: ShaderMaterial;
  private nightLamps: ShaderMaterial;
  private now = new Set3D();
  private loose = new Set3D();
  private cables: Cables | null = null;
  /** Draws a followed cable faintly through whatever stands in front of it. */
  private through: Mesh | null = null;

  constructor(shared: Shared, beams: number) {
    const set = (kind: Kind) => ({ hard: hard(shared, kind, beams), caster: caster(shared, kind), marked: marked(shared, kind) });
    this.solid = { merged: set('merged'), repeated: set('repeated'), cable: set('cable'), flag: set('flag') };
    this.print = ink(shared, beams);
    this.behind = behind(shared);
    this.lamps = lampMaterial(shared);
    this.nightLamps = lampMaterial(shared, 0.85);
    this.night = nightLook(shared);
  }

  private body(into: Set3D, shape: Shape, kind: Kind, shadow = true): void {
    const m = this.solid[kind];
    into.add(this.lit, shape, m.hard, NEAREST[kind]);
    into.add(this.glow, shape, this.night.glass[kind], kind === 'cable' ? 2 : 0);
    // Nobody can tell from its shadow how finely a thing is drawn, and shadows are drawn far more often than anything else.
    if (shadow) into.add(this.casters, same(shape.far), m.caster);
    into.add(this.marks, shape, m.marked);
  }

  show(parts: Parts, cables: Cables | null): void {
    const old = this.now;
    this.cables = cables;
    this.pull(null, null);
    const now = (this.now = new Set3D());
    this.body(now, same(parts.solid.geometry()), 'merged');
    this.through = cables && now.add(this.lit, cables, this.behind, 4);
    if (cables) this.body(now, cables, 'cable');
    for (const [name, copies] of parts.copies) {
      const shape = copiesOf(name, copies);
      if (name === 'flag') { now.add(this.lit, shape, this.solid.flag.hard, NEAREST.flag); now.add(this.glow, shape, this.night.glass.flag, 3); }
      else this.body(now, shape, 'repeated', name.startsWith('plug') || name === 'punched');
    }
    now.add(this.glow, same(edgeMesh(parts.solid.edges, parts.copies)), this.night.edges, 1);
    const words = same(parts.ink.geometry());
    now.add(this.lit, words, this.print, 5);
    now.add(this.glow, words, this.night.words, 5);
    const lamps = lampShape(parts.lamps);
    this.lights = { shape: lamps, list: parts.lamps };
    now.add(this.lit, same(lamps), this.lamps, 6);
    now.add(this.glow, same(lamps), this.nightLamps, 6);
    old.clear();
  }

  /** `full` draws every shape in all its detail. `run` says a cable is being followed. `sees` says which places are in the picture. */
  suit(full: boolean, run: boolean, sees: (b: Box) => boolean): void {
    this.now.suit(full); this.loose.suit(full);
    if (full && this.cables) drawOnly(this.cables.near, this.cables.patches, sees);
    if (this.through) this.through.visible = run;
  }

  /** Shows the cable being pulled out, or puts it away. It throws no shadow on the wall: it is gone in a moment. */
  pull(cable: BufferGeometry | null, plugs: Parts | null): void {
    this.loose.clear();
    if (!cable) return;
    const draw = (shape: Shape, kind: Kind): void => {
      this.loose.add(this.lit, shape, this.solid[kind].hard);
      this.loose.add(this.glow, shape, this.night.glass[kind], 2);
      this.loose.add(this.casters, same(shape.far), this.solid[kind].caster);
    };
    draw(same(cable), 'cable');
    for (const [name, copies] of plugs?.copies ?? []) draw(copiesOf(name, copies), 'repeated');
  }

  dispose(): void {
    this.now.clear(); this.loose.clear();
    for (const s of Object.values(this.solid)) for (const m of Object.values(s)) m.dispose();
    for (const m of [this.print, this.behind, this.lamps, this.nightLamps, this.night.edges, this.night.words, ...Object.values(this.night.glass)]) m.dispose();
  }
}
