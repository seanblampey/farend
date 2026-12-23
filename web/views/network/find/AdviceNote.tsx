// Something the scanner noticed that explains what is on the page.
import { ChevronDown } from 'lucide-react';
import type { Advice } from '../../../../shared/schema.ts';
import { PortLight } from '../../../ui/index.ts';
import s from './tester.module.css';

/** `folded` shows only its title until someone asks, where the thing it explains matters more than the explanation. */
export function AdviceNote({ advice: a, folded = false }: { advice: Advice; folded?: boolean }) {
  const light = <PortLight state={a.tone === 'warning' ? 'slow' : 'off'} />;
  if (folded && a.text) return <details className={s.folded}><summary>{light}<b>{a.title}</b><ChevronDown size={16} aria-hidden="true" /></summary><p>{a.text}</p></details>;
  return <div className={s.advice}>{light}<div><p><b>{a.title}</b></p>{a.text && <p>{a.text}</p>}</div></div>;
}
