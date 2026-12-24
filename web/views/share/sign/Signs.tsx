// Door signs as they come out of the printer.
import type { CSSProperties } from 'react';
import { DoorSign } from '../../../draw/DoorSign.tsx';
import { A5 } from '../print/paper.ts';
import { sizeOf, type Sign, type SignPaper } from './layout.ts';
import s from './sign.module.css';

const One = ({ sign }: { sign: Sign }) => <DoorSign site={sign.site} rack={sign.rack ?? undefined} url={sign.url} className={s.sign} />;

/** A sign this many millimetres wide. `--one` is a hundredth of the part between its margins, which are 8% on each side. */
const wide = (mm: number): CSSProperties => ({ width: `${mm}mm`, '--one': `${(mm * 0.84) / 100}mm` }) as CSSProperties;

export function SignSheet({ signs, paper }: { signs: (Sign | null)[]; paper: SignPaper }) {
  if (paper === 'a5') return signs[0] && <div style={wide(A5.width)}><One sign={signs[0]} /></div>;
  const { width } = sizeOf(paper);
  // Two A5 signs fit side by side on A4. Letter is narrower, so there they are a little smaller and what is left over goes above them.
  const each = Math.min(A5.width, width / 2);
  return (
    <>
      {signs.map((sign, i) => sign && <div key={i} className={s.half} style={{ ...wide(each), left: `${(width / 2 - each) / 2 + (i * width) / 2}mm` }}><One sign={sign} /></div>)}
      <i className={s.cut} style={{ left: `${width / 2}mm` }} />
    </>
  );
}
