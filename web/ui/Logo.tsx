import { Link } from 'wouter';
import { WIRES } from '../../shared/words.ts';
import s from './kit.module.css';

// Brighter on the dark jack, deeper on the pale one, so all eight wires read in either theme.
const INK: Record<string, string> = {
  '#e8711a': 'light-dark(#f58a3d, #d9620f)', '#2e9b57': 'light-dark(#45c779, #23854a)', '#2563c9': 'light-dark(#5b93f2, #2563c9)', '#7b5537': 'light-dark(#b98359, #7b5537)',
};

/** A network jack with its eight wires in order. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <path d="M3 8.500h4.500V5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v3.500H25a1 1 0 0 1 1 1V24a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9.500a1 1 0 0 1 1-1z" fill="currentColor" />
      {WIRES.map((w, i) => {
        const x = 4.700 + i * 2.400;
        return (
          <g key={w.name}>
            {w.striped && <rect x={x} y={13} width={1.800} height={9} fill="light-dark(#fafcfb, #b9c4c1)" />}
            <rect x={w.striped ? x + 0.900 : x} y={13} width={w.striped ? 0.900 : 1.800} height={9} style={{ fill: INK[w.solid] }} />
          </g>
        );
      })}
    </svg>
  );
}

export const Logo = ({ to = '/' }: { to?: string }) => <Link to={to} className={s.logo} aria-label="Farend, front page"><Mark />Farend</Link>;
