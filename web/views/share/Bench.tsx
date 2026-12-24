// The pieces every kind of printing shares: choices on the left, and on the right the paper with its Print button above it.
import { ChevronDown, Printer } from 'lucide-react';
import { useId, useState, type ReactNode, type Ref } from 'react';
import { Button } from '../../ui/index.ts';
import s from './share.module.css';

type BenchProps = {
  options: ReactNode;
  /** What will come out, e.g. '132 labels on 7 sheets of A4'. */
  sum?: ReactNode;
  hint?: ReactNode;
  /** The one main button: a PrintButton, or whatever has to happen before anything can be printed. */
  action?: ReactNode;
  /** The strip with the main button in it. */
  bar?: Ref<HTMLDivElement>;
  children: ReactNode;
};
export function Bench({ options, sum, hint, action, bar, children }: BenchProps) {
  return (
    <div className={s.bench}>
      <div className={s.options}>{options}</div>
      <section className={s.work} aria-label="What will print">
        {sum && <div ref={bar} className={s.bar}><p className={s.barWords} role="status"><strong>{sum}</strong>{hint && <span>{hint}</span>}</p>{action}</div>}
        {children}
      </section>
    </div>
  );
}

export const PrintButton = ({ words, run, main = true }: { words: string; run: () => void; main?: boolean }) => (
  <Button look={main ? 'main' : 'line'} icon={<Printer size={17} aria-hidden="true" />} onClick={run}>{words}</Button>
);

/** Some choices that belong together, under one name. */
export const Group = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className={s.group}><legend>{title}</legend>{children}</fieldset>;

/** Choices that start out of the way, for things people only sometimes need. */
export function Fold({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.fold}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{title}<ChevronDown size={17} aria-hidden="true" /></button>
      {open && <div className={s.foldBody}>{children}</div>}
    </div>
  );
}

export type Option<T> = { value: T; name: ReactNode; about?: ReactNode; picture?: ReactNode };
/** Pick one, with a picture or an example of each. */
export function Choices<T extends string>({ title, value, onChange, options, side }: { title: string; value: T; onChange: (v: T) => void; options: Option<T>[]; side?: boolean }) {
  const name = useId();
  return (
    <Group title={title}>
      <div className={s.choices} data-side={side || undefined}>
        {options.map((o) => (
          <label key={o.value} className={s.choice}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            {o.picture}<span>{o.name}</span>{o.about && <small>{o.about}</small>}
          </label>
        ))}
      </div>
    </Group>
  );
}

/** Something people need to know before they print. */
export const Note = ({ tone = 'plain', children }: { tone?: 'plain' | 'look' | 'bad'; children: ReactNode }) => <div className={s.note} data-tone={tone}>{children}</div>;
