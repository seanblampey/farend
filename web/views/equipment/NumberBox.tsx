// A box for a number, with its unit inside it. While someone is typing, what they typed stays as it is, and the checks say what is wrong.
import { Minus, Plus } from 'lucide-react';
import { useRef, useState, type InputHTMLAttributes, type MouseEvent } from 'react';
import { TextInput } from '../../ui/index.ts';
import { passOn } from './passOn.ts';
import s from './workshop.module.css';

type NumberBoxProps = {
  /** NaN is a box someone has just emptied. null is one that was left empty on purpose. */
  value: number | null;
  onChange: (n: number | null) => void;
  min: number;
  max: number;
  unit?: string;
  /** Buttons for one less and one more, and what they are called. */
  buttons?: { less: string; more: string };
  /** Empty means null, for something Farend can work out itself. */
  mayBeEmpty?: boolean;
  onDone?: () => void;
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'id' | 'aria-describedby' | 'aria-invalid' | 'aria-label' | 'placeholder'>;

const write = (n: number | null): string => (n == null || Number.isNaN(n) ? '' : String(Math.round(n * 10) / 10));

export function NumberBox({ value, onChange, min, max, unit, buttons, mayBeEmpty = false, onDone, ...wired }: NumberBoxProps) {
  const read = (typed: string): number | null => (typed.trim() ? Number(typed) : mayBeEmpty ? null : NaN);
  const [text, setText] = useState(write(value));
  // Undo, the drawing and the buttons can all change the number behind its back.
  if (write(read(text)) !== write(value)) setText(write(value));
  // Leaving it empty brings back the last number that made sense.
  const good = useRef(value);
  if (value === null || (value >= min && value <= max)) good.current = value;
  const box = useRef<HTMLInputElement>(null);
  const step = (e: MouseEvent<HTMLElement>, by: number) => {
    const from = value == null || Number.isNaN(value) ? good.current ?? min : value;
    onChange(Math.min(Math.max(Math.round(from) + by, min), max));
    if (e.detail === 0) passOn(e.currentTarget, () => box.current); // pressed from the keyboard; on a phone it would only cover the page with one
  };
  return (
    <span className={s.number} data-unit={unit} data-buttons={buttons ? true : undefined}>
      {buttons && <button type="button" onClick={(e) => step(e, -1)} disabled={value != null && value <= min} aria-label={buttons.less}><Minus size={15} aria-hidden="true" /></button>}
      <TextInput ref={box} type="number" inputMode="decimal" min={min} max={max} step="any" value={text} {...wired}
        onChange={(e) => { setText(e.target.value); onChange(read(e.target.value)); }}
        onBlur={() => { if (Number.isNaN(value)) onChange(good.current); onDone?.(); }}
        onWheel={(e) => e.currentTarget.blur() /* scrolling the page must not change a number on the way past */} />
      {buttons && <button type="button" onClick={(e) => step(e, 1)} disabled={value != null && value >= max} aria-label={buttons.more}><Plus size={15} aria-hidden="true" /></button>}
    </span>
  );
}
