// A whole number with a button either side, for thumbs. Goes inside a Field, which gives it its label.
import { Minus, Plus } from 'lucide-react';
import { useState, type KeyboardEvent, type Ref } from 'react';
import s from './stepper.module.css';

type StepperProps = {
  ref?: Ref<HTMLInputElement>;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  /** What one press changes, for the buttons: '1 port', '5 cm'. */
  by: string;
  step?: number;
  /** The id of the words that say what is wrong with it, when they are too long to stand under it. */
  wrong?: string;
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
};

export function Stepper({ value, onChange, min, max, by, step = 1, wrong, ...wired }: StepperProps) {
  // What is in the box while someone types, which may be nothing at all for a moment.
  const [typed, setTyped] = useState<string | null>(null);
  const put = (n: number) => { setTyped(null); onChange(Math.min(max, Math.max(min, n))); };
  const type = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 4);
    setTyped(digits);
    if (digits && Number(digits) >= min && Number(digits) <= max) onChange(Number(digits));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const steps = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!steps) return;
    e.preventDefault();
    put(value + steps * step);
  };
  return (
    <div className={s.stepper}>
      <button type="button" aria-label={`${by} less`} disabled={value <= min} onClick={() => put(value - step)}><Minus size={16} aria-hidden="true" /></button>
      <input inputMode="numeric" autoComplete="off" role="spinbutton" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} value={typed ?? value}
        onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onKeyDown={onKeyDown} onBlur={() => { if (typed) put(Number(typed)); else setTyped(null); }} {...wired} {...(wrong && { 'aria-invalid': true, 'aria-describedby': wrong })} />
      <button type="button" aria-label={`${by} more`} disabled={value >= max} onClick={() => put(value + step)}><Plus size={16} aria-hidden="true" /></button>
    </div>
  );
}
