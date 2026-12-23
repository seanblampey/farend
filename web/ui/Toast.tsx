import { X } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Button, IconButton } from './Button.tsx';
import s from './kit.module.css';

type Toast = { id: number; text: string; tone: 'plain' | 'bad'; action?: { label: string; run: () => void } };
let list: Toast[] = [];
let next = 1;
const watchers = new Set<() => void>();
const set = (l: Toast[]) => { list = l; for (const w of watchers) w(); };
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const drop = (id: number) => { clearTimeout(timers.get(id)); timers.delete(id); set(list.filter((t) => t.id !== id)); };

/** A short message at the bottom of the screen. Bad news stays longer. The same words are never stacked twice. */
export function say(text: string, o: { tone?: Toast['tone']; action?: Toast['action'] } = {}): void {
  for (const t of list) if (t.text === text) drop(t.id);
  const id = next++;
  set([...list.slice(-2), { id, text, tone: o.tone ?? 'plain', action: o.action }]);
  timers.set(id, setTimeout(() => drop(id), o.tone === 'bad' ? 9000 : o.action ? 7000 : 4000));
}

export function Toasts() {
  const items = useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => list, () => list);
  const box = useRef<HTMLDivElement>(null);
  // The top layer keeps messages above open dialogs; re-opening moves them back to the top.
  useEffect(() => { const el = box.current; if (!el) return; if (el.matches(':popover-open')) el.hidePopover(); if (items.length) el.showPopover(); }, [items]);
  return (
    <div ref={box} popover="manual" className={s.toasts} role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={s.toast} data-tone={t.tone} role={t.tone === 'bad' ? 'alert' : undefined}>
          <span>{t.text}</span>
          {t.action && <Button size="small" onClick={() => { t.action?.run(); drop(t.id); }}>{t.action.label}</Button>}
          <IconButton size="small" icon={<X size={16} />} label="Dismiss" onClick={() => drop(t.id)} />
        </div>
      ))}
    </div>
  );
}
