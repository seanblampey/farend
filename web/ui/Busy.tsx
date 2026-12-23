import s from './kit.module.css';

/** Eight wires lighting in turn. Sits inside buttons, or beside words saying what is happening. */
export function Busy() {
  return <span className={s.busy} aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}</span>;
}

/** Fills a space while something loads. Always says what. */
export function Waiting({ children }: { children: string }) {
  return <p className={s.waiting} role="status"><Busy />{children}</p>;
}

/** A quiet block standing in for something about to appear. */
export function Bone({ width = '100%', height = 14 }: { width?: number | string; height?: number }) {
  return <span className={s.bone} style={{ width, height }} aria-hidden="true" />;
}
