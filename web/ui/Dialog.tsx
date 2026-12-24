import { X } from 'lucide-react';
import { useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Button, IconButton } from './Button.tsx';
import s from './kit.module.css';
import { markStart, startHere, useModal } from './modal.ts';
import { messagesAbove } from './Toast.tsx';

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
  /** The address already says that it is open, as '/sites?new=1' does, so going back closes it anyway. */
  inAddress?: boolean;
};

/** A window over the page. The keyboard goes to its first box, or to whatever has `ref={startHere}`, stays inside, and goes back where it was. */
export function Dialog({ title, onClose, children, foot, width, onSubmit, keepOpen, inAddress }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useModal(ref, { before: (el) => markStart(el, heading.current), inAddress });
  const inside = (
    <>
      <div className={s.dialogHead}><h2 ref={heading} id={id}>{title}</h2><IconButton icon={<X size={18} />} label="Close" size="small" onClick={onClose} /></div>
      <div className={s.dialogBody}>{children}</div>
      <div ref={messagesAbove} className={s.dialogFoot}>{foot}</div>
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
    <Dialog title={title} onClose={onClose} foot={<><Button ref={startHere} look="plain" onClick={onClose}>Cancel</Button><Button look={danger ? 'danger' : 'main'} busy={busy} onClick={yes}>{action}</Button></>}>
      <p>{children}</p>
    </Dialog>
  );
}
