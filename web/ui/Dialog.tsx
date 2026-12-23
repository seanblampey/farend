import { X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Button, IconButton } from './Button.tsx';
import s from './kit.module.css';

type DialogProps = {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Buttons along the bottom, main one last. */
  foot?: ReactNode;
  width?: number;
  /** Makes the whole dialog a form: Enter submits. */
  onSubmit?: () => void;
  /** Clicking outside does nothing, so typed work isn't lost by accident. Escape still closes. */
  keepOpen?: boolean;
};

/** A window over the page. Focus moves in, stays in, and goes back where it was. */
export function Dialog({ title, onClose, children, foot, width, onSubmit, keepOpen }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // Before React takes the window off the page: only a window that is still there gives the keyboard back when it closes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  const inside = (
    <>
      <div className={s.dialogHead}><h2 id={id}>{title}</h2><IconButton icon={<X size={18} />} label="Close" size="small" onClick={onClose} /></div>
      <div className={s.dialogBody}>{children}</div>
      <div className={s.dialogFoot}>{foot}</div>
    </>
  );
  const style = width ? ({ '--dialog-width': `${width}px` } as CSSProperties) : undefined;
  return (
    <dialog ref={ref} className={s.dialog} style={onSubmit ? { ...style, display: undefined } : style} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (!keepOpen && e.target === ref.current) onClose(); }}>
      {onSubmit
        ? <form style={{ display: 'contents' }} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{inside}</form>
        : inside}
    </dialog>
  );
}

/** Asks before something that can't be undone. The button says exactly what will happen. */
export function Confirm({ title, children, action, danger = true, onYes, onClose }: { title: string; children: ReactNode; action: string; danger?: boolean; onYes: () => Promise<unknown> | unknown; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const yes = async () => { setBusy(true); try { await onYes(); onClose(); } finally { setBusy(false); } };
  return (
    <Dialog title={title} onClose={onClose} foot={<><Button look="plain" onClick={onClose}>Cancel</Button><Button look={danger ? 'danger' : 'main'} busy={busy} onClick={yes}>{action}</Button></>}>
      <p>{children}</p>
    </Dialog>
  );
}
