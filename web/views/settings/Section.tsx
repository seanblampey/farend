import { useId, type ReactNode, type Ref } from 'react';
import s from './settings.module.css';

/** A heading with a word of explanation on the left, and what you can do about it on the right. */
export function Section({ title, about, children, heading }: { title: string; about?: ReactNode; children: ReactNode; heading?: Ref<HTMLHeadingElement> }) {
  const id = useId();
  return (
    <section className={s.section} aria-labelledby={id}>
      <div className={s.side}><h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>{about}</div>
      <div className={s.main}>{children}</div>
    </section>
  );
}
