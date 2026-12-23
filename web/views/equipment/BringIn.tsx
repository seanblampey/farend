// Adds a type someone else saved as a file, then shows it.
import { Upload } from 'lucide-react';
import { useRef, useState, type ComponentProps } from 'react';
import type { Template } from '../../../shared/schema.ts';
import { Button } from '../../ui/index.ts';
import type { Mine } from './useMine.ts';
import s from './wall.module.css';

export function BringIn({ mine, onIn, children = 'Add from a file', ...look }: { mine: Mine; onIn: (t: Template) => void; children?: string } & Pick<ComponentProps<typeof Button>, 'look' | 'size'>) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const read = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const added = await mine.bringIn(file);
    setBusy(false);
    if (added) onIn(added);
  };
  return (
    <>
      <Button className={s.bringIn} icon={<Upload size={16} />} busy={busy} onClick={() => input.current?.click()} {...look}>{children}</Button>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { const file = e.target.files?.[0]; void read(file); e.target.value = ''; /* so the same file can be chosen again */ }} />
    </>
  );
}
