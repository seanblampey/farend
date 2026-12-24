import { create } from 'qrcode';
import { useMemo } from 'react';
import { readAloud } from './aloud.ts';

/** A QR code as one crisp shape, black on white whatever the theme, because phones expect it that way. */
export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const { size, d } = useMemo(() => {
    const { modules } = create(text, { errorCorrectionLevel: 'M' });
    let d = '';
    // Runs of dark squares become one rectangle, so no hairlines show between them on paper.
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) {
      if (!modules.get(y, x)) continue;
      const from = x;
      while (x < modules.size && modules.get(y, x)) x++;
      d += `M${from} ${y}h${x - from}v1h${from - x}z`;
    }
    return { size: modules.size, d };
  }, [text]);
  const edge = 4; // the quiet border a scanner needs
  return (
    <svg viewBox={`${-edge} ${-edge} ${size + edge * 2} ${size + edge * 2}`} {...readAloud(label)} className={className} shapeRendering="crispEdges">
      <path d={`M${-edge} ${-edge}h${size + edge * 2}v${size + edge * 2}h${-(size + edge * 2)}z`} fill="#ffffff" />
      <path d={d} fill="#0d1112" />
    </svg>
  );
}
