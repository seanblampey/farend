import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { opensOver } from './back.ts';
import { Button, IconButton } from './Button.tsx';
import s from './kit.module.css';
import { markStart, startHere, useModal } from './modal.ts';
import { WindowSteps } from './steps.tsx';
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
  /** Clicking outside does nothing. For a window somebody spends a while in. */
  keepOpen?: boolean;
  /**
   * Whether something in here would be lost. If so, Escape, the cross, clicking outside and going back all ask first. A Cancel button of its own
   * doesn't, because that is an answer already. Words say what would be lost, when it isn't something that was filled in.
   */
  unsaved?: boolean | string | (() => boolean | string);
  /** The address already says that it is open, as '/sites?new=1' does, so going back closes it anyway. */
  inAddress?: boolean;
};

/** A window over the page. The keyboard goes to its first box, or to whatever has `ref={startHere}`, stays inside, and goes back where it was. */
export function Dialog({ title, onClose, children, foot, width, onSubmit, keepOpen, unsaved, inAddress }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useModal(ref, { before: (el) => markStart(el, heading.current), inAddress });
  const [steps] = useState<(() => void)[]>(() => []);
  const [asking, setAsking] = useState('');
  const wouldLose = (): string => { const x = typeof unsaved === 'function' ? unsaved() : unsaved; return x === true ? 'What you filled in here would be lost.' : x || ''; };
  const leave = () => { const lost = wouldLose(); if (lost) setAsking(lost); else onClose(); };
  /** Escape, or going back. */
  const goBack = () => { const back = steps.at(-1); if (back) back(); else leave(); };
  const now = useRef({ goBack, wouldLose });
  now.current = { goBack, wouldLose };
  // Going back from an address that opens a window would take the window away before it can ask. With a place of its own on top of that, it is asked.
  const guards = !!inAddress && !!unsaved;
  useEffect(() => (guards ? opensOver(() => now.current.goBack()) : undefined), [guards]);
  // The same goes for closing the tab, where the browser does the asking.
  const canLose = unsaved !== undefined;
  useEffect(() => {
    if (!canLose) return;
    const ask = (e: BeforeUnloadEvent) => { if (now.current.wouldLose()) e.preventDefault(); };
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [canLose]);
  const inside = (
    <>
      <div className={s.dialogHead}><h2 ref={heading} id={id}>{title}</h2><IconButton icon={<X size={18} />} label="Close" size="small" onClick={leave} /></div>
      <div className={s.dialogBody}><WindowSteps value={steps}>{children}</WindowSteps></div>
      <div ref={messagesAbove} className={s.dialogFoot}>{foot}</div>
    </>
  );
  const style = width ? ({ '--dialog-width': `${width}px` } as CSSProperties) : undefined;
  return (
    <>
      <dialog ref={ref} className={s.dialog} style={onSubmit ? { ...style, display: undefined } : style} aria-labelledby={id}
        onCancel={(e) => {
          if (e.target !== e.currentTarget || !e.cancelable) return; // a file chooser that is closed says 'cancel' as well
          e.preventDefault();
          goBack();
        }}
        onClose={() => {
          // Pressing Escape twice with nothing in between closes a window whatever the page says. It comes back, and closes only if it may.
          const el = ref.current;
          if (!el?.isConnected || el.open) return;
          el.showModal();
          goBack();
        }}
        onPointerDown={(e) => { if (!keepOpen && e.target === ref.current) leave(); }}>
        {onSubmit
          ? <form style={{ display: 'contents' }} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{inside}</form>
          : inside}
      </dialog>
      {asking && <Confirm title="Close without saving?" action="Close without saving" no="Keep editing" onYes={onClose} onClose={() => setAsking('')}>{asking}</Confirm>}
    </>
  );
}

/** Asks before something that can't be undone. The button says exactly what will happen. */
type ConfirmProps = { title: string; children: ReactNode; action: string; /** The button that leaves things as they are. */ no?: string; danger?: boolean; onYes: () => Promise<unknown> | unknown; onClose: () => void };
export function Confirm({ title, children, action, no = 'Cancel', danger = true, onYes, onClose }: ConfirmProps) {
  const [busy, setBusy] = useState(false);
  const yes = async () => { setBusy(true); try { await onYes(); onClose(); } finally { setBusy(false); } };
  return (
    <Dialog title={title} onClose={onClose} foot={<><Button ref={startHere} look="plain" onClick={onClose}>{no}</Button><Button look={danger ? 'danger' : 'main'} busy={busy} onClick={yes}>{action}</Button></>}>
      <p>{children}</p>
    </Dialog>
  );
}
