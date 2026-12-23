// Things worth a look: where the record and the network disagree, each with its fix.
import type { Suggestion } from '../../../shared/live.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useCanEdit, useSite, useSiteStore } from '../../app/site.tsx';
import { Button, PortLight, say } from '../../ui/index.ts';
import s from './inspect.module.css';

/** 'Add to the record' becomes 'Added to the record'. */
export const doneWords = (action: string): string => {
  const [verb, ...rest] = action.split(' ');
  const past: Record<string, string> = { Add: 'Added', Update: 'Updated', Move: 'Moved', Use: 'Changed to', Fill: 'Filled', Change: 'Changed', Remove: 'Removed', Record: 'Recorded', Save: 'Saved', Put: 'Put' };
  return past[verb] ? [past[verb], ...rest].join(' ') : 'Record updated';
};

/** Says no to a suggestion, with a way back. */
export function useDismiss(): (it: Suggestion) => Promise<void> {
  const { backend } = useSession();
  const store = useSiteStore();
  return async (it) => {
    const { site, patchLive } = store.getState();
    const set = async (no: boolean) => {
      patchLive((l) => ({ ...l, dismissed: no ? [...l.dismissed, it.id] : l.dismissed.filter((x) => x !== it.id) }));
      try { await backend.dismiss(site.id, it.id, no); } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); await store.getState().reload().catch(() => {}); }
    };
    await set(true);
    say('Farend won’t mention that again', { action: { label: 'Undo', run: () => void set(false) } });
  };
}

export function WorthItem({ it, open = false }: { it: Suggestion; /** Show the reasons straight away. */ open?: boolean }) {
  const select = useSite((x) => x.select);
  const change = useSite((x) => x.change);
  const canEdit = useCanEdit();
  const dismiss = useDismiss();
  return (
    <li className={s.worth}>
      <PortLight state={it.tone === 'fault' ? 'bad' : it.tone === 'look' ? 'slow' : 'off'} label={it.tone === 'fault' ? 'Something is wrong' : it.tone === 'look' ? 'Worth a look' : 'Tidying up'} />
      <div className={s.worthText}>
        <button type="button" className={s.worthTitle} onClick={() => select(it.about)}>{it.title}</button>
        <p>{it.detail}</p>
        {it.because.length > 0 && <details open={open || undefined}><summary>How we know</summary><ul>{it.because.map((b) => <li key={b}>{b}</li>)}</ul></details>}
        {canEdit && (
          <div className={s.buttons}>
            {it.ops.length > 0 && <Button size="small" look="solid" onClick={() => void change(it.ops, doneWords(it.action))}>{it.action}</Button>}
            <Button size="small" look="plain" onClick={() => void dismiss(it)}>{it.ops.length > 0 ? 'No, leave it' : 'Stop telling me'}</Button>
          </div>
        )}
      </div>
    </li>
  );
}
