// Outlines for things that are a place rather than a shape of their own: a jack, an empty unit, a whole rack, or the spot a
// carried device would drop into. Each is a plain box; only the edge of what it covers on the screen is ever drawn.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, DoubleSide, Mesh, type Scene } from 'three';
import { CHANNEL, SEPARATE, make } from './materials.ts';
import { corners, type Box } from './vec.ts';
import type { Shared } from './shared.ts';

/** 1 hovered, 2 selected, 3 can't go there. The same numbers as `mark` in objects.ts. */
export type Mark = 1 | 2 | 3;
export type Marked = { box: Box; mark: Mark };

const MOST = 12;
const FACES = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];

export class Marks {
  private mesh: Mesh<BufferGeometry, ReturnType<typeof make>>;
  private last = '';

  constructor(shared: Shared, scene: Scene) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(MOST * 8 * 3), 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aMark', new BufferAttribute(new Float32Array(MOST * 8), 1).setUsage(DynamicDrawUsage));
    g.setIndex(Array.from({ length: MOST }, (_, i) => FACES.map((k) => i * 8 + k)).flat());
    g.setDrawRange(0, 0);
    this.mesh = new Mesh(g, make(shared, {
      ...SEPARATE, side: DoubleSide,
      vertexShader: 'attribute float aMark; flat varying float vMark; void main() { vMark = aMark; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${CHANNEL} flat varying float vMark; void main() { gl_FragColor = channel(vMark); }`,
    }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  get any(): boolean { return this.last !== ''; }

  /** Returns true when that changed anything. */
  set(list: Marked[]): boolean {
    const now = list.map((m) => `${m.mark}:${m.box.min.join()}:${m.box.max.join()}`).join('|');
    if (now === this.last) return false;
    this.last = now;
    const g = this.mesh.geometry;
    const [at, mark] = [g.getAttribute('position') as BufferAttribute, g.getAttribute('aMark') as BufferAttribute];
    list.slice(0, MOST).forEach((m, i) => corners(m.box).forEach((p, k) => { at.setXYZ(i * 8 + k, p[0], p[1], p[2]); mark.setX(i * 8 + k, m.mark); }));
    at.needsUpdate = mark.needsUpdate = true;
    g.setDrawRange(0, Math.min(MOST, list.length) * 36);
    return true;
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
