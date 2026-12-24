// Notices that whoever is using Farend may do more or less than a moment ago, so that the page never has to be loaded again for it.
import type { SiteEvent } from '../../shared/schema.ts';
import { BackendError, type Backend } from './backend.ts';

/** Asking again because of these would go round in circles. */
const ABOUT_THEM = ['state', 'signIn'];
const IS_NEWS: readonly string[] = ['signed-out', 'not-allowed'];

/** The same backend. `onChange` is called when it is time to ask again who this is, and `onSignOut` when they asked to be signed out. */
export function noticing(backend: Backend, { onChange, onSignOut }: { onChange: () => void; onSignOut: () => void }): Backend {
  const listen: Backend['listen'] = (id, onEvent, onLink) => backend.listen(id, (e: SiteEvent) => { if (e.type === 'you') onChange(); else onEvent(e); }, onLink);
  return new Proxy(backend, {
    get(from, name) {
      if (name === 'listen') return listen;
      const member: unknown = Reflect.get(from, name);
      if (typeof member !== 'function') return member;
      return (...args: unknown[]) => {
        if (name === 'signOut') onSignOut();
        const reply: unknown = member.apply(from, args);
        if (reply instanceof Promise && !ABOUT_THEM.includes(String(name))) reply.catch((e) => { if (e instanceof BackendError && IS_NEWS.includes(e.kind)) onChange(); });
        return reply;
      };
    },
  });
}
