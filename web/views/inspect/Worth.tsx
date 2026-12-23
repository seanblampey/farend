// Things worth a look: where the record and the network disagree, each with its fix.
import type { Suggestion, Target } from '../../../shared/live.ts';
import type { Run } from '../../../shared/trace.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useCanEdit, useSite, useSiteStore, useSuggestions } from '../../app/site.tsx';
import { sameTarget } from '../../app/where.ts';
import { Button, PortLight, say } from '../../ui/index.ts';
import s from './inspect.module.css';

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

/**
 * The findings that belong on the card of one thing: about it, about the run of cable it is on, or with a fix that changes that run.
 * Nothing on a shared page, where so much is left out that comparing would only turn up false alarms.
 */
export function WorthOn({ targets, run }: { targets: Target[]; run?: Run }) {
  const all = useSuggestions();
  if (useSession().backend.mode === 'shared') return null;
  const about = [...targets, ...(run?.steps ?? []).map((x): Target => (x.type === 'cable' ? { type: 'cable', id: x.cableId } : { type: 'port', deviceId: x.deviceId, portId: x.portId }))];
  const ends = new Set(run?.steps.flatMap((x) => (x.type === 'port' ? [x.deviceId] : [])));
  const list = all.filter((x) => about.some((t) => sameTarget(x.about, t))
    || (x.tone === 'fault' && x.about.type === 'device' && ends.has(x.about.id))
    || (x.about.type !== 'site' && x.ops.some((op) => (op.op === 'cable.update' || op.op === 'cable.remove') && run?.cables.includes(op.id))));
  return list.length > 0 && <ul className={s.worthList}>{list.map((x) => <WorthItem key={x.id} it={x} />)}</ul>;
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
            {it.ops.length > 0 && <Button size="small" look="solid" onClick={() => void change(it.ops, it.action === 'Add to the record' ? 'Added to the record' : 'Record updated')}>{it.action}</Button>}
            <Button size="small" look="plain" onClick={() => void dismiss(it)}>{it.ops.length > 0 ? 'No, leave it' : 'Stop telling me'}</Button>
          </div>
        )}
      </div>
    </li>
  );
}
