import { CircleCheck, CircleDashed, Flag } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Status } from '../../shared/schema.ts';
import { STATUS_WORDS, jacketName } from '../../shared/words.ts';
import s from './kit.module.css';
import { useTitle } from './Page.tsx';

/** Text that is really printed on a label: cable labels and port names. Yellow tape means 'look at this'. */
export const Tape = ({ children, look = false }: { children: ReactNode; look?: boolean }) => <span className={`${s.tape} ${look ? s.tapeLook : ''}`}>{children}</span>;

/** A port light. `label` is what a screen reader says; leave it out when words beside it already say so. */
export function PortLight({ state, label }: { state: 'good' | 'slow' | 'bad' | 'off'; label?: string }) {
  return <span className={s.light} data-state={state} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

/** A light and words, for whether something is working. */
export const State = ({ tone, children }: { tone: 'good' | 'slow' | 'bad' | 'plain'; children: ReactNode }) => (
  <span className={s.state} data-tone={tone}><PortLight state={tone === 'plain' ? 'off' : tone} />{children}</span>
);

/** How sure we are about a record. Shape changes as well as colour. */
export function RecordStatus({ status }: { status: Status }) {
  const Icon = status === 'confirmed' ? CircleCheck : status === 'flagged' ? Flag : CircleDashed;
  return <span className={s.state} data-tone={status === 'confirmed' ? 'plain' : status === 'flagged' ? 'bad' : 'slow'}><Icon size={14} aria-hidden="true" />{STATUS_WORDS[status]}</span>;
}

/** A piece of a cable's jacket. Only an outline when nobody has said what colour it is, so nobody goes looking for that colour. */
export const Swatch = ({ color, named = false }: { color: string | null; named?: boolean }) => (
  <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
    <span className={s.swatch} data-unsaid={color === null || undefined} style={{ background: color ?? undefined }} aria-hidden="true" />
    {named && (color === null ? <span className="quiet">{jacketName(color)}</span> : jacketName(color))}
  </span>
);

export const Key = ({ children }: { children: ReactNode }) => <kbd className={s.key}>{children}</kbd>;

/** What to show when there is nothing yet: say what will be here, and give the button that fills it. `alone` is for when it has the whole page to itself. */
export function Empty({ title, children, actions, alone = false }: { title: string; children?: ReactNode; actions?: ReactNode; alone?: boolean }) {
  const Title = alone ? 'h1' : 'h2';
  const words = <div className={s.empty}><Title>{title}</Title>{children && <p>{children}</p>}{actions && <div className={s.emptyActions}>{actions}</div>}</div>;
  return alone ? <div className={s.alone}><TabTitle>{title}</TabTitle>{words}</div> : words;
}
const TabTitle = ({ children }: { children: string }) => { useTitle(children); return null; };
