import { useId } from 'react';
import type { Side } from '../../../../shared/lookup.ts';
import s from './chooser.module.css';

/** A patch panel has a jack on the front and a cable punched down on the back, and people mix them up. */
export function SidePick({ value, onChange }: { value: Side; onChange: (side: Side) => void }) {
  const name = useId();
  return (
    <fieldset className={s.sides}>
      <legend>Which side of the panel?</legend>
      {([['front', 'The front', 'where leads plug in'], ['back', 'The back', 'where the building’s cables come in']] as const).map(([side, title, about]) => (
        <label key={side}>
          <input type="radio" name={name} checked={value === side} onChange={() => onChange(side)} />
          <span><strong>{title}</strong>, {about}</span>
        </label>
      ))}
    </fieldset>
  );
}
