import { useId, type ReactNode, type Ref } from 'react';
import s from './settings.module.css';

/** A heading with a word of explanation on the left, and what you can do about it on the right. */
export function Section({ title, about, children, heading, id: own }: { title: string; about?: ReactNode; children: ReactNode; heading?: Ref<HTMLHeadingElement>; /** Lets a link open the page at this part, with ?see=. */ id?: string }) {
  const made = useId();
  const id = own ?? made;
  return (
    <section className={s.section} aria-labelledby={id}>
      <div className={s.side}><h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>{about}</div>
      <div className={s.main}>{children}</div>
    </section>
  );
}
