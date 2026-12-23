// The equipment people here have made: loading it, saving it, taking it away and bringing it in from a file.
import { useCallback, useMemo, useRef } from 'react';
import type { Template } from '../../../shared/schema.ts';
import type { BackendError } from '../../app/backend.ts';
import { asBackendError, useLoad, useSession } from '../../app/session.tsx';
import { say } from '../../ui/index.ts';
import { readFile, settle } from './file.ts';
import { fullName } from './glance.ts';

export type Mine = {
  /** null until it has loaded. */
  types: Template[] | null;
  problem: BackendError | null;
  reload: () => Promise<void>;
  /** Saves it and returns what was saved, or throws a BackendError. */
  keep: (t: Template) => Promise<Template>;
  /** Takes it away and offers to put it back. False when it was refused. */
  remove: (t: Template) => Promise<boolean>;
  /** Reads a file and adds what is in it. Returns the type to show, or null when there was something wrong with it. */
  bringIn: (file: File) => Promise<Template | null>;
};

const byName = (a: Template, b: Template): number => fullName(a).localeCompare(fullName(b), 'en-AU', { numeric: true, sensitivity: 'base' });

export function useMine(): Mine {
  const { backend } = useSession();
  const { data, problem, reload, set } = useLoad(() => backend.equipment(), [backend]);
  const latest = useRef<Template[]>([]);
  latest.current = data ?? [];
  const put = useCallback((list: Template[]) => { latest.current = list; set(list); }, [set]);

  const keep = useCallback(async (t: Template) => {
    const saved = await backend.saveEquipment(t);
    put([...latest.current.filter((x) => x.id !== saved.id), saved]);
    return saved;
  }, [backend, put]);

  const remove = useCallback(async (t: Template) => {
    try { await backend.removeEquipment(t.id); } catch (e) { say(`‘${t.model}’ is still here. ${asBackendError(e).message}`, { tone: 'bad' }); return false; }
    put(latest.current.filter((x) => x.id !== t.id));
    const putBack = () => { keep(t).then(() => say(`Put ‘${t.model}’ back`), (e) => say(asBackendError(e).message, { tone: 'bad' })); };
    say(`Removed ‘${t.model}’. Sites that use it keep their own copy.`, { action: { label: 'Undo', run: putBack } });
    return true;
  }, [backend, keep, put]);

  const bringIn = useCallback(async (file: File) => {
    try {
      const found = settle(readFile(await file.text()), latest.current);
      if ('already' in found) { say(`You already have this one: ‘${found.already.model}’`); return found.already; }
      const added = await keep(found.add);
      say(`Added ‘${added.model}’ to your equipment`, { action: { label: 'Undo', run: () => { void remove(added); } } });
      return added;
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); return null; }
  }, [keep, remove]);

  const types = useMemo(() => (data ? [...data].sort(byName) : null), [data]);
  return useMemo(() => ({ types, problem, reload, keep, remove, bringIn }), [types, problem, reload, keep, remove, bringIn]);
}
