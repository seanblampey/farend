import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { TextInput } from '../../ui/index.ts';

type Props = { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max' | 'step'>;

/** A number that can be half typed. Only a number within the limits counts, and leaving the box puts the last good one back. */
export function NumberInput({ value, onChange, min = 0, max = 999, step = 1, ...rest }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((t) => (Number(t) === value && t.trim() ? t : String(value))); }, [value]);
  const read = (t: string): number | null => { const n = Number(t.replace(',', '.')); return t.trim() && Number.isFinite(n) && n >= min && n <= max ? n : null; };
  return (
    <TextInput type="number" inputMode={step < 1 ? 'decimal' : 'numeric'} min={min} max={max} step={step} value={text} {...rest}
      onChange={(e) => { setText(e.target.value); const n = read(e.target.value); if (n !== null) onChange(step < 1 ? n : Math.round(n)); }}
      onBlur={() => setText(String(value))} />
  );
}
