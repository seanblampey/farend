import type { ReactNode } from 'react';
import { useArrive } from './useArrive.ts';
import s from './window.module.css';

/** The facts under the picture of a cable, once both of its ends are in. */
export function Details({ children }: { children: ReactNode }) {
  const box = useArrive<HTMLDivElement>();
  return <div ref={box} className={s.details}><h3 className="only-read-aloud" tabIndex={-1} data-arrive-touch>About this cable</h3>{children}</div>;
}
