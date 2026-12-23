import type { PortBox } from '../../shared/faceplate.ts';

/** How large a port's name is printed on its face, in millimetres, or 0 when there is no room for it. */
export function nameSize(b: PortBox): number {
  const most = Math.min(4.6, b.w * 0.36);
  const size = Math.min(most, b.room - (b.labelAt === 'above' ? 3.2 : 2));
  return size >= Math.min(3.4, most) ? size : 0;
}
