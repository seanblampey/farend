import type { Watch } from '../../../../shared/schema.ts';
import type { BackendError } from '../../../app/backend.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useSiteStore } from '../../../app/site.tsx';

/** Changes how this site is watched: here at once, then on the server. Gives back what went wrong, after putting it back as it was. */
export function useSetWatch(): (watch: Watch) => Promise<BackendError | null> {
  const { backend } = useSession();
  const store = useSiteStore();
  return async (watch) => {
    const { site, live, patchLive } = store.getState();
    const before = live.watch;
    patchLive((l) => ({ ...l, watch }));
    try { await backend.setWatch(site.id, watch); return null; } catch (e) {
      patchLive((l) => ({ ...l, watch: before }));
      return asBackendError(e);
    }
  };
}
