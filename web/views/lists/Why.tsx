// Why there is something to do about a device or a cable. The shape changes as well as the colour, so it can be told apart without seeing red from orange.
import { CircleDashed, CircleHelp, Flag, Tag } from 'lucide-react';
import type { ReactNode } from 'react';
import { PortLight } from '../../ui/index.ts';
import type { CableTodo } from './cables.ts';
import type { DeviceTodo } from './devices.ts';
import s from './list.module.css';

type Reason = DeviceTodo['why'] | CableTodo['why'];
const MARKS: Partial<Record<Reason, ReactNode>> = {
  flagged: <Flag size={14} aria-hidden="true" />, stops: <CircleHelp size={14} aria-hidden="true" />, confirm: <CircleDashed size={14} aria-hidden="true" />, bare: <Tag size={14} aria-hidden="true" />,
};
const isBad = (why: Reason): boolean => why === 'flagged' || why === 'quiet' || why === 'dead';

export function Why({ why, bad = isBad(why), children }: { why: Reason; bad?: boolean; children?: ReactNode }) {
  return <span className={s.why} data-tone={bad ? 'bad' : 'slow'}><i>{MARKS[why] ?? <PortLight state={bad ? 'bad' : 'slow'} />}</i>{children && <span className="clip">{children}</span>}</span>;
}
/** The same mark beside a reason in a menu. */
export const markFor = (why: Reason | 'any'): ReactNode => (why === 'any' ? undefined : <Why why={why} />);
