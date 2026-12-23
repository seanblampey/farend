import { splitPort } from './ends.ts';
import s from './list.module.css';

/** What is on the end of a cable. Where there isn't room the name is cut short and the port isn't: 'Packaging sw… port 17'. */
export function EndText({ text }: { text: string }) {
  const parts = splitPort(text);
  return parts ? <span className={s.end}><span className="clip">{parts.name}</span><span> {parts.port}</span></span> : <span className="clip">{text}</span>;
}
