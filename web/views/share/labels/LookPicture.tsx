// A small drawing of how a label goes on a cable.
import { JACKETS } from '../../../../shared/words.ts';
import type { Look } from './design.ts';
import s from './labels.module.css';

type Props = {
  look: Look;
  /** A flag's words run along the cable, rather than away from it. */
  along?: boolean;
  words: string;
  color?: string;
};
export function LookPicture({ look, along, words, color = JACKETS[0].hex }: Props) {
  const text = words.length > 8 ? `${words.slice(0, 7).trimEnd()}…` : words;
  return (
    <svg viewBox="0 0 120 52" className={s.picture} aria-hidden="true">
      {look === 'flag' && !along ? (
        <>
          <path d="M20 -4v60" stroke={color} strokeWidth={9} />
          <path d="M17.5 -4v60" className={s.shine} />
          <rect x={14} y={9} width={86} height={34} rx={1.5} className={s.sticker} />
          <path d="M26 9v34" className={s.crease} />
          <text x={63} y={31} className={s.sample} fontSize={14}>{text}</text>
        </>
      ) : (
        <>
          <path d="M-4 12h128" stroke={color} strokeWidth={9} />
          <path d="M-4 9.5h128" className={s.shine} />
          {look === 'flag' ? (
            <>
              <rect x={32} y={6} width={56} height={40} rx={1.5} className={s.sticker} />
              <path d="M32 18h56" className={s.crease} />
              <text x={60} y={37} className={s.sample} fontSize={14}>{text}</text>
            </>
          ) : (
            <>
              <rect x={24} y={4} width={72} height={16} rx={1.5} className={s.sticker} />
              <text x={60} y={16.2} className={s.sample} fontSize={12}>{text}</text>
            </>
          )}
        </>
      )}
    </svg>
  );
}
