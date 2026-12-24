// The lower part of the Network page: ways to help Farend see more.
import type { Credential } from '../../../../shared/schema.ts';
import { useLoad, useSession } from '../../../app/session.tsx';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { say } from '../../../ui/index.ts';
import s from './ask.module.css';
import { loginsNow, withLogin } from './attempt.ts';
import { Helpers } from './Helpers.tsx';
import { KeepWatch } from './KeepWatch.tsx';
import { Logins } from './Logins.tsx';
import { Part } from './pieces.tsx';
import { useSetWatch } from './useSetWatch.ts';
import { loginsFor } from './whose.ts';

/** Sits below the scan on the Network page. `onLogins` is called whenever a login is added or removed, so the scan form can list it. */
export function AskPanels({ onLogins }: { onLogins: () => void }) {
  const { backend, can } = useSession();
  const store = useSiteStore();
  const siteId = useSite((x) => x.site.id);
  const setWatch = useSetWatch();
  const mayLook = can('editor'); // people who can only look are never told about logins or helpers
  const logins = useLoad<Credential[]>(async () => (mayLook ? loginsFor(siteId, await backend.credentials()) : []), [backend, mayLook, siteId]);

  const changed = () => { onLogins(); return logins.reload(); };
  const kept = async (login: Credential) => {
    void changed();
    // Keeping watch repeats the choices of an earlier scan, so a new login would never be used unless it joins them.
    if (!store.getState().live.watch.request) return;
    const known = await loginsNow(backend, [...logins.data ?? [], login]);
    const { watch } = store.getState().live;
    const problem = watch.request && await setWatch({ ...watch, request: withLogin(watch.request, login.id, known) });
    if (problem && watch.on) say(`Keeping watch isn’t using “${login.name}” yet. ${problem.message}`, { tone: 'bad' });
  };
  return (
    <section id="ask" className={s.ask} aria-label="Help Farend see more">
      {mayLook && (
        <Part id="ask-logins" title="Switches and consoles" about="Farend can see what is on a network by itself, but most switches won’t say which port each thing is in without a login. Give it one, and it can tell you what is on the far end of every cable.">
          <Logins heading="ask-logins" logins={logins.data} problem={logins.problem} mayChange={can('admin')} onChange={changed} onKept={(l) => void kept(l)} onTried={() => void logins.reload()} />
        </Part>
      )}
      <Part id="ask-watch" title="Keep watch" about="Farend looks again by itself, and says when something on watch goes quiet or a lead is moved.">
        <KeepWatch logins={mayLook ? logins.data : null} />
      </Part>
      {mayLook && (
        <Part id="ask-helpers" title="A network this computer can’t reach" about="Run a small helper on a computer at the other place. It looks around from there and tells Farend what it finds.">
          <Helpers heading="ask-helpers" />
        </Part>
      )}
    </section>
  );
}
