import { CircleAlert, Search, X } from 'lucide-react';
import { useId, type InputHTMLAttributes, type KeyboardEvent, type ReactElement, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes, cloneElement } from 'react';
import s from './kit.module.css';

type Wired = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean };

/** A labelled input. Wires up the label, hint and error for screen readers by itself. */
export function Field({ label, hint, error, hideLabel, children }: { label: string; hint?: ReactNode; error?: string | null; hideLabel?: boolean; children: ReactElement<Wired> }) {
  const id = useId();
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={s.field}>
      <label htmlFor={id} className={hideLabel ? 'only-read-aloud' : s.label}>{label}</label>
      {cloneElement(children, { id, 'aria-describedby': about, 'aria-invalid': error ? true : undefined })}
      {hint && <div id={`${id}-hint`} className={s.hint}>{hint}</div>}
      {error && <div id={`${id}-error`} className={s.error} role="alert"><CircleAlert size={15} style={{ marginTop: 2 }} aria-hidden="true" />{error}</div>}
    </div>
  );
}

const cx = (extra?: string): string => (extra ? `${s.input} ${extra}` : s.input);
export const TextInput = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) => <input className={cx(className)} autoComplete="off" {...p} />;
export const TextArea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) => <textarea className={cx(className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) => <select className={cx(className)} {...p} />;

/** Empties a box the way a person would, so whoever listens to it hears. */
function empty(box: HTMLInputElement): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, '');
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.focus();
}

type SearchProps = InputHTMLAttributes<HTMLInputElement> & { label: string; ref?: Ref<HTMLInputElement>; /** Off where a cross beside the box already does it. */ cross?: boolean };

/** A box for finding things. Its cross and the Escape key empty it, in every browser alike; a page that uses Escape for something else stops it in its own `onKeyDown`. */
export function SearchInput({ label, className, cross = true, onKeyDown, ...p }: SearchProps) {
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.key === 'Escape' && p.value && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); empty(e.currentTarget); }
  };
  return (
    <div className={s.search}>
      <Search size={16} aria-hidden="true" />
      <input type="search" aria-label={label} autoComplete="off" spellCheck={false} {...p} className={cx(className)} onKeyDown={keys} />
      {cross && p.value ? <button type="button" className={s.clear} tabIndex={-1} aria-label="Clear the search" onClick={(e) => empty(e.currentTarget.previousElementSibling as HTMLInputElement)}><X size={16} aria-hidden="true" /></button> : null}
    </div>
  );
}

export function Check({ label, hint, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <label className={s.check}>
      <input type="checkbox" aria-describedby={hint ? id : undefined} {...p} />
      <span className={s.checkText}><span>{label}</span>{hint && <span id={id} className={s.hint}>{hint}</span>}</span>
    </label>
  );
}

type SegmentsProps<T extends string> = {
  label: string;
  /** null when none of them is how things are now. */
  value: T | null;
  onChange: (v: T) => void;
  /** Pressing the one that is chosen already. */
  onAgain?: () => void;
  options: { value: T; label: ReactNode; title?: string; disabled?: boolean }[];
};
/** Pick one of a few. Works like radio buttons from the keyboard. */
export function Segments<T extends string>({ label, value, onChange, onAgain, options }: SegmentsProps<T>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={s.segments}>
      {options.map((o) => (
        <label key={o.value} className={s.segment} title={o.title}>
          <input type="radio" name={name} checked={o.value === value} disabled={o.disabled} onChange={() => onChange(o.value)} onClick={o.value === value ? onAgain : undefined} />
          {o.label}
        </label>
      ))}
    </div>
  );
}
