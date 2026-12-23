import { Tape } from '../../../ui/index.ts';
import s from './fields.module.css';

/** Words that would suit the box above. Using them takes this button away, so the keyboard goes back to the box. */
export function Suggest({ offer, words, onUse }: { offer: string; words: string; onUse: (words: string) => void }) {
  return (
    <button type="button" className={s.suggest} onClick={(e) => {
      const box = e.currentTarget.parentElement?.querySelector('input');
      onUse(words);
      // With a finger that would only bring up the keyboard on the screen.
      if (e.detail === 0 || !matchMedia('(pointer: coarse)').matches) box?.focus();
    }}>{offer} <Tape>{words}</Tape></button>
  );
}
