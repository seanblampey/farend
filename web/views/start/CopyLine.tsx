// Something worth copying on a line of its own, with a button that says so. For words that are shown once and then used elsewhere.
import { Check, Copy } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Button, writeClipboard } from '../../ui/index.ts';
import s from './copy-line.module.css';

export function CopyLine({ text, what, name }: { text: string; what: string; name?: string }) {
  const { done, copy } = useCopy(text);
  return (
    <div className={s.line}>
      <div className={s.words}>{name && <span className={s.name}>{name}</span>}<span className="num">{text.split(' ').map((word, i) => <Fragment key={i}>{i > 0 && ' '}<span className={s.word}>{word}</span></Fragment>)}</span></div>
      <Button size="small" look="plain" icon={done ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} aria-label={done ? `Copied ${what}` : `Copy ${what}`} onClick={copy}>{done ? 'Copied' : 'Copy'}</Button>
    </div>
  );
}

/** Copies, then says so for a moment. */
export function useCopy(text: string): { done: boolean; copy: () => Promise<void> } {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    if (!await writeClipboard(text)) return;
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1800);
  };
  return { done, copy };
}
