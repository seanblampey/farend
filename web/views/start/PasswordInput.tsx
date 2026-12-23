// A password box people can look inside. Password managers fill it like any other, and pasting always works.
import { useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type Ref } from 'react';
import { TextInput } from '../../ui/index.ts';
import s from './password.module.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { ref?: Ref<HTMLInputElement>; what?: string };

export function PasswordInput({ what = 'password', className, ...rest }: Props) {
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Browsers only offer to save what was in a hidden password box, so hide it again on the way out.
  useEffect(() => {
    const form = box.current?.closest('form');
    const hide = () => setShown(false);
    form?.addEventListener('submit', hide);
    return () => form?.removeEventListener('submit', hide);
  }, []);
  const look = (e: KeyboardEvent) => setCaps(e.getModifierState('CapsLock'));
  return (
    <div className={s.password} ref={box}>
      <TextInput {...rest} className={`${s.input} ${className ?? ''}`} type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" autoCorrect="off" onKeyDown={look} onKeyUp={look} onBlur={() => setCaps(false)} />
      <button type="button" className={s.show} aria-label={`${shown ? 'Hide' : 'Show'} the ${what}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
      <span className={s.caps} role="status">{caps && 'Caps Lock is on'}</span>
    </div>
  );
}
