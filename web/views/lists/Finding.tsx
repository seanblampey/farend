// The row above a list: type to find, filters that say how many each would leave, and how much of the list is showing.
import { ChevronDown } from 'lucide-react';
import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Button, Menu, MenuItem, MenuRule, SearchInput } from '../../ui/index.ts';
import { Blank } from './Blank.tsx';
import s from './list.module.css';
import type { Nothing } from './nothing.ts';

type FindingProps = {
  ref?: Ref<HTMLInputElement>;
  /** 'Find a device' */
  label: string;
  hint: string;
  q: string;
  /** Someone has gone to the box and is about to type. */
  onReady: () => void;
  onType: (q: string) => void;
  /** Pressing Down or Enter goes to the list: the first row, or straight into the best match. */
  onInto: (open: boolean) => void;
  children: ReactNode;
  /** '12 of 47 devices' */
  showing: string;
  /** Puts everything back. null when nothing is being left out. */
  onAll: (() => void) | null;
  end?: ReactNode;
};
export function Finding({ ref, label, hint, q, onReady, onType, onInto, children, showing, onAll, end }: FindingProps) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && q.trim())) { e.preventDefault(); onInto(e.key === 'Enter'); }
    else if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); onType(''); }
  };
  return (
    <div className={s.filters} role="search">
      <div className={s.find}><SearchInput ref={ref} label={label} placeholder={hint} value={q} enterKeyHint="search" onFocus={onReady} onChange={(e) => onType(e.target.value)} onKeyDown={onKeyDown} /></div>
      {children}
      <div className={s.left}><span role="status" className="num">{showing}</span>{onAll && <Button size="small" look="plain" onClick={onAll}>Show all</Button>}{end}</div>
    </div>
  );
}

export type Option<T extends string> = { value: T; label: string; /** How many choosing it would leave. Leave out when nobody can say yet. */ count?: number; icon?: ReactNode };

/** One of a kind: 'Room', which becomes 'Taproom 7' once chosen. */
export function Pick<T extends string>({ name, any, options, value, onChange }: { name: string; any: string; options: Option<T>[]; value: T | null; onChange: (v: T | null) => void }) {
  const chosen = options.find((o) => o.value === value);
  return (
    <Menu label={name} button={<Button className={s.pick} data-on={!!chosen || undefined} aria-label={`${name}: ${chosen ? [chosen.label, chosen.count].filter((x) => x !== undefined).join(', ') : any.toLowerCase()}`}><span className="clip">{chosen?.label ?? name}</span>{chosen?.count !== undefined && <span className={s.many}>{chosen.count}</span>}<ChevronDown size={15} aria-hidden="true" /></Button>}>
      <MenuItem checked={!chosen} onSelect={() => onChange(null)}>{any}</MenuItem>
      <MenuRule />
      {options.map((o) => <MenuItem key={o.value} icon={o.icon} checked={o === chosen} disabled={o.count === 0 && o !== chosen} end={o.count !== undefined && <span className="num">{o.count}</span>} onSelect={() => onChange(o.value)}>{o.label}</MenuItem>)}
    </Menu>
  );
}

/** On or off: 'Needs a look 3'. */
export function Only({ on, count, onChange, children }: { on: boolean; count: number; onChange: (on: boolean) => void; children: ReactNode }) {
  return <Button aria-pressed={on} disabled={!count && !on} onClick={() => onChange(!on)}>{children}<span className={s.many}>{count}</span></Button>;
}

/** In place of the list when nothing is left in it. */
export function NothingFits({ say, onAll, onLoosen }: { say: Nothing; onAll: () => void; onLoosen: () => void }) {
  return <div className={s.none}><Blank title={say.title} actions={say.loosen ? <Button onClick={onLoosen}>Take the filters off</Button> : <Button onClick={onAll}>Show all of them</Button>}>{say.text}</Blank></div>;
}
