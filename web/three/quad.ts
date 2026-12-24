// Draws one material over the whole of whatever is being drawn into.
import { BufferAttribute, BufferGeometry, Camera, Mesh, type Material, type WebGLRenderer } from 'three';

const triangle = new BufferGeometry();
triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
triangle.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const sheet = new Mesh(triangle);
sheet.frustumCulled = false;
const eye = new Camera();

export const FILL = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export function fullScreen(renderer: WebGLRenderer, material: Material): void {
  sheet.material = material;
  renderer.render(sheet, eye);
}
