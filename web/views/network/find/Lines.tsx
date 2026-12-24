// What came of the last scan, a line at a time. Each line goes to the place where it can be dealt with.
import type { ReactNode } from 'react';
import type { Suggestion } from '../../../../shared/live.ts';
import { count } from '../../../../shared/words.ts';
import { PortLight } from '../../../ui/index.ts';
import type { Tally } from './hosts.ts';
import s from './lines.module.css';

type Light = 'good' | 'slow' | 'bad' | 'off';
export function Line({ light, onClick, children }: { light: Light; onClick?: () => void; children: ReactNode }) {
  return <li className={s.line}><PortLight state={light} />{onClick ? <button type="button" onClick={onClick}>{children}</button> : <span>{children}</span>}</li>;
}

export type Go = 'faults' | 'new' | 'checks' | 'tidy' | 'quiet' | 'passing';
type LinesProps = {
  tally: Tally;
  faults: Suggestion[];
  /** New devices, and cables a switch can prove that nobody wrote down. Without the ones someone said no to. */
  fresh: Suggestion[];
  checks: Suggestion[];
  tidy: Suggestion[];
  go: (to: Go) => void;
  /** Good news that comes before the rest. */
  lead?: ReactNode;
  /** Whatever else matters right now. */
  children?: ReactNode;
};
export function Lines({ tally, faults, fresh, checks, tidy, go, lead, children }: LinesProps) {
  const { counts, answered, earlier } = tally;
  const devices = fresh.filter((x) => x.kind === 'new-device').length;
  const cables = fresh.length - devices;
  const isAllWell = answered > 0 && !faults.length && !fresh.length && !checks.length && !counts.quiet;
  // When everything quiet is on watch, the line about fixing has already said so.
  const isQuietSaid = !tally.quietUnwatched && faults.some((x) => x.kind === 'quiet');
  return (
    <ul className={s.lines}>
      {lead}
      {faults.length > 0 && <Line light="bad" onClick={() => go('faults')}>{count(faults.length, 'thing needs', 'things need')} fixing</Line>}
      {devices > 0 && <Line light="slow" onClick={() => go('new')}>{count(devices, 'isn’t', 'aren’t')} in the record</Line>}
      {cables > 0 && <Line light="slow" onClick={() => go('new')}>{count(cables, 'cable isn’t', 'cables aren’t')} in the record</Line>}
      {checks.length > 0 && <Line light="slow" onClick={() => go('checks')}>{count(checks.length, 'thing needs', 'things need')} checking</Line>}
      {counts.quiet > 0 && !isQuietSaid && <Line light="off" onClick={() => go('quiet')}>{count(counts.quiet, 'has', 'have')} gone quiet</Line>}
      {isAllWell && !lead && <Line light="good"><b>{tally.allRecorded ? 'Everything that answered is in the record' : 'Nothing to add'}, and nothing looks wrong</b></Line>}
      {tidy.length > 0 && <Line light="off" onClick={() => go('tidy')}>{count(tidy.length, 'small thing', 'small things')} to tidy up</Line>}
      <Passing n={counts.passing} go={go} />
      {earlier > 0 && <Line light="off">{count(earlier, 'more', 'more')} answered an earlier scan of other addresses</Line>}
      {children}
    </ul>
  );
}
const Passing = ({ n, go }: { n: number; go: (to: Go) => void }) => n > 0 && <Line light="off" onClick={() => go('passing')}>{count(n, 'phone or laptop is', 'phones and laptops are')} passing through</Line>;

/** The same place on the page when none of it is written down yet, where there is only one thing worth saying. */
export const FirstLines = ({ tally: { answered, counts }, go, children }: { tally: Tally; go: (to: Go) => void; children?: ReactNode }) => (
  <ul className={s.lines}>
    <Line light="slow">{answered === 1
      ? <><b>It isn’t in the record yet.</b> Add it now, then give it a better name as you go.</>
      : <><b>None of them is in the record yet.</b> Add them now, then rename or remove them as you go.</>}</Line>
    <Passing n={counts.passing} go={go} />
    {children}
  </ul>
);
