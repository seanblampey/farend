// What this window does in one picture: every row of a sheet becomes a lead.
import type { CSSProperties } from 'react';
import { JACKETS } from '../../../../../shared/words.ts';
import s from './import.module.css';
import { Plug } from '../LeadPicture.tsx';

const colour = (name: string): string => JACKETS.find((j) => j.name === name)?.hex ?? JACKETS[0].hex;
/** Where each lead leaves the sheet, where its plug hangs, and the words on its row. */
const ROWS = [
  { color: colour('Blue'), from: 48, to: 31, words: 'M12 48h15M39 48h13M64 48h9' },
  { color: colour('Yellow'), from: 72, to: 66, words: 'M12 72h11M39 72h17M64 72h12' },
  { color: colour('Green'), from: 96, to: 101, words: 'M12 96h17M39 96h10M64 96h10' },
];

/** `over` is while a file is being held over the window: the leads reach out a little further. */
export function SheetPicture({ over }: { over: boolean }) {
  return (
    <svg className={s.picture} viewBox="0 0 164 121" data-over={over || undefined} aria-hidden="true">
      <g className={s.leadsOut}>
        {ROWS.map((r) => (
          <g key={r.color} style={{ '--c': r.color } as CSSProperties}>
            {[s.cordEdge, s.cord].map((c) => <path key={c} className={c} d={`M70 ${r.from}H88C102 ${r.from} 100 ${r.to} 118 ${r.to}H122`} />)}
            <g transform={`translate(137 ${r.to}) rotate(-90) scale(.56)`}><Plug kind="cat6" /></g>
          </g>
        ))}
      </g>
      <path className={s.paper} d="M3.5 12.5h79v96h-79a3 3 0 0 1-3-3v-90a3 3 0 0 1 3-3z" />
      <path className={s.heads} d="M3.5 13h78.5v22.5H1V15.5A2.5 2.5 0 0 1 3.5 13z" />
      <path className={s.grid} d="M1 36h81.5M1 60h81.5M1 84h81.5M33 13v95M58 13v95" />
      <path className={s.headWords} d="M8 24.5h17M39 24.5h12M64 24.5h11" />
      {ROWS.map((r) => <path key={r.color} className={s.rowWords} d={r.words} />)}
    </svg>
  );
}
