// What setting up and signing in share: the wall, the headline, and what is said when something goes wrong.
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Doorway } from '../../app/Shell.tsx';
import s from './door.module.css';
import { Wall, type Plug } from './Wall.tsx';

export function Door({ title, intro, plug, tape, children }: { title: string; intro: ReactNode; plug: Plug; tape: string; children: ReactNode }) {
  return (
    <Doorway>
      <div className={s.door}>
        <h1>{title}</h1>
        <div className={s.rest}>{intro && <p className={s.intro}>{intro}</p>}{children}</div>
        <div className={s.wall}><Wall plug={plug} tape={tape} /></div>
      </div>
    </Doorway>
  );
}

/** Something about the whole form, said just above its button. */
export const Notice = ({ tone = 'bad', children }: { tone?: 'bad' | 'slow'; children: ReactNode }) => (
  <div className={s.notice} data-tone={tone} role="alert"><CircleAlert size={18} aria-hidden="true" /><div>{children}</div></div>
);
