// The port on its real face, close up, with the label drawn on a strip of tape as it is typed.
import { useCallback, type CSSProperties } from 'react';
import type { PortBox } from '../../../../shared/faceplate.ts';
import { portLight } from '../../../../shared/light.ts';
import { endKey, isPanel, lookup, portInfo, templateOf } from '../../../../shared/lookup.ts';
import type { Device, Site, SiteLive } from '../../../../shared/schema.ts';
import { isPowerPort } from '../../../../shared/words.ts';
import { Face } from '../../../draw/Face.tsx';
import { plugOf } from '../../../draw/lead.ts';
import { cropAround } from './port-facts.ts';
import s from './port.module.css';

const ROOM = 21; // mm of wall for the tape
const SIZE = 7.2; // mm high letters

export function PortPicture({ site, live, device: d, box: b, side, label, off }: { site: Site; live: SiteLive; device: Device; box: PortBox; side: 'front' | 'rear'; label: string; off: boolean }) {
  const t = templateOf(site, d);
  const crop = cropAround(b, t);
  const jack = useCallback((id: string) => {
    const l = lookup(site);
    const cable = l.cableAt.get(endKey(d.id, id)) ?? l.cableAt.get(endKey(d.id, id, 'back'));
    const unlit = isPanel(d) || isPowerPort(portInfo(site, d.id, id)?.kind ?? 'rj45');
    return { plug: plugOf(cable), light: unlit ? null : id === b.id && off ? 'off' as const : portLight(site, live, d.id, id).light };
  }, [site, live, d, b, off]);

  // Jacks in the bottom row are labelled underneath, so the line to the tape never crosses another jack.
  const under = b.labelAt === 'below';
  const top = under ? crop.y : crop.y - ROOM;
  const cx = b.x + b.w / 2;
  const w = Math.min(crop.w - 6, label ? Math.max(18, label.length * SIZE * 0.52 + 7) : 34);
  const x = Math.min(Math.max(cx - w / 2, crop.x + 3), crop.x + crop.w - 3 - w);
  const tapeY = under ? crop.y + crop.h + 5.5 : crop.y - 15.5;
  // Round the jack and the number printed beside it.
  const frame = { x: b.x - 1.3, y: b.y - (under ? 1.6 : 7.6), width: b.w + 2.6, height: b.h + 9.2 };
  const [from, to] = under ? [frame.y + frame.height, tapeY] : [tapeY + 10, frame.y];
  return (
    <svg viewBox={`${crop.x} ${top} ${crop.w} ${crop.h + ROOM}`} aria-hidden="true">
      <Face template={t} side={side} jack={jack} />
      {/* The wall over whatever is above or below the part that is on show. */}
      <rect x={crop.x} y={under ? crop.y + crop.h : top} width={crop.w} height={ROOM} className={s.wall} />
      <path d={`M${cx} ${from}V${to}`} className={s.pointer} />
      <rect {...frame} rx={1.8} className={s.pointer} />
      <rect x={x} y={tapeY} width={w} height={10} rx={1} className={s.tape} data-empty={!label || undefined} />
      {label && <text x={x + w / 2} y={tapeY + 7.5} className={s.words} style={{ fontSize: SIZE } as CSSProperties} textLength={label.length * SIZE * 0.52 > w - 6 ? w - 6 : undefined} lengthAdjust="spacingAndGlyphs">{label}</text>}
    </svg>
  );
}
