import { CircleAlert, Search } from 'lucide-react';
import { useId, type InputHTMLAttributes, type ReactElement, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes, cloneElement } from 'react';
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

export function SearchInput({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; ref?: Ref<HTMLInputElement> }) {
  return <div className={s.search}><Search size={16} aria-hidden="true" /><input type="search" aria-label={label} autoComplete="off" spellCheck={false} {...p} className={cx(p.className)} /></div>;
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

/** Pick one of a few. Works like radio buttons from the keyboard. */
export function Segments<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string; disabled?: boolean }[] }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={s.segments}>
      {options.map((o) => (
        <label key={o.value} className={s.segment} title={o.title}>
          <input type="radio" name={name} checked={o.value === value} disabled={o.disabled} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}
