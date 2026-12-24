import { useEffect, useEffectEvent, useState } from 'react';

export type Incoming = { files: File[]; text: string; how: 'dropped' | 'pasted'; /** A whole folder can't be read. */ folder: boolean };

/** Takes whatever is dropped or pasted anywhere on the page, so nobody has to aim. True while something is held over it. */
export function useIncoming(take: (x: Incoming) => void): boolean {
  const [over, setOver] = useState(false);
  const onTake = useEffectEvent(take);
  useEffect(() => {
    /** Words being moved about inside a box are no business of ours. */
    const wanted = (e: DragEvent): boolean => {
      const types = e.dataTransfer?.types ?? [];
      return types.includes('Files') || (types.includes('text/plain') && !(e.target as Element | null)?.closest?.('textarea'));
    };
    const hold = (e: DragEvent) => {
      if (!wanted(e)) return;
      e.preventDefault(); // or the browser would leave the page to open the file
      setOver(true);
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => {
      if (!wanted(e) || !e.dataTransfer) return;
      e.preventDefault();
      setOver(false);
      const { files, items } = e.dataTransfer;
      onTake({ files: [...files], text: e.dataTransfer.getData('text/plain'), how: 'dropped', folder: [...items].some((i) => i.webkitGetAsEntry?.()?.isDirectory) });
    };
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!files.length && !text) return;
      e.preventDefault();
      // Excel puts a picture of the cells beside the cells themselves, and a copied file comes with its name in words.
      const useFiles = !text.trim() || files.some((f) => !f.type.startsWith('image/'));
      onTake({ files: useFiles ? files : [], text, how: 'pasted', folder: false });
    };
    const all: [string, (e: never) => void][] = [['dragenter', hold], ['dragover', hold], ['dragleave', leave], ['drop', drop], ['paste', paste]];
    for (const [name, on] of all) addEventListener(name, on as EventListener);
    return () => { for (const [name, on] of all) removeEventListener(name, on as EventListener); };
  }, []);
  return over;
}
