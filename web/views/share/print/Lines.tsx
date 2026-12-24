// Draws words that were broken into lines before the page was made up. Each line is a line of its own here, so none of them can break
// anywhere else. The space between two is for whoever hears or copies them.
import type { Line } from './lines.ts';
import s from './print.module.css';

export const Lines = ({ of }: { of: (string | Line)[] }) => (
  <>
    {of.map((x, i) => {
      const { words, small } = typeof x === 'string' ? { words: x, small: '' } : x;
      return <span key={i} className={s.line}>{words}{words && small && ' '}{small && <small>{small}</small>}{i < of.length - 1 && ' '}</span>;
    })}
  </>
);
