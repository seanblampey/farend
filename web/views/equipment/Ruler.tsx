// The steel rule along the top of the bench. Gear is pushed up against its zero, so every place on it can be read straight off.
import s from './bench.module.css';

type RulerProps = { from: number; to: number; /** The edge that touches the gear, in millimetres. */ y: number; /** Pixels for each millimetre. */ scale: number; mark?: { from: number; to: number } | null };

export function Ruler({ from, to, y, scale, mark }: RulerProps) {
  const px = 1 / scale;
  // Something as wide as a television is drawn so small that its rule needs fewer marks.
  const [every, fine] = scale >= 3 ? [50, 10] : scale >= 0.55 ? [100, 10] : [200, 50];
  const ticks = Array.from({ length: Math.floor(to / fine) - Math.ceil(from / fine) + 1 }, (_, i) => (Math.ceil(from / fine) + i) * fine);
  const long = (n: number) => (n % 100 === 0 ? 9 : n % 50 === 0 ? 7 : 4) * px;
  const size = 10.5 * px;
  const tag = mark ? String(Math.round(mark.from)) : '';
  const near = (n: number) => !!mark && Math.abs(n - mark.from) * scale < 9 + (String(n).length + tag.length) * 3.4;
  // Numbers close to an end stay inside it, because on a phone the rule is cut there and carries on below.
  const lean = (n: number) => ((n - from) * scale < 14 ? 'start' : (to - n) * scale < 14 ? 'end' : 'middle');
  return (
    <g className={s.ruler} aria-hidden="true">
      <path d={`M${from} ${y}H${to}${ticks.map((n) => `M${n} ${y}v${-long(n)}`).join('')}`} strokeWidth={px} />
      {ticks.filter((n) => n % every === 0 && !near(n)).map((n) => <text key={n} x={n + (n === 0 ? 3 * px : 0)} y={y - 12 * px} fontSize={size} textAnchor={lean(n)}>{n}{n === 0 && ' mm'}</text>)}
      {mark && mark.to > from && mark.from < to && (
        <g className={s.mark}>
          <rect x={mark.from} y={y - 4 * px} width={mark.to - mark.from} height={4 * px} />
          {mark.from >= from && <text x={mark.from} y={y - 12 * px} fontSize={size * 1.08} textAnchor={lean(mark.from)}>{tag}</text>}
        </g>
      )}
    </g>
  );
}
