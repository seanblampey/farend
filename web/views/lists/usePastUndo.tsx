// Undo for any change in the history, whoever made it. It asks first, because a lot may have happened since.
import { useMemo, useState, type ReactNode } from 'react';
import type { PastChange } from '../../../shared/past-change.ts';
import type { Activity } from '../../../shared/schema.ts';
import { capital } from '../../../shared/words.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useSite, useSiteStore } from '../../app/site.tsx';
import { ago, useNow } from '../../app/time.ts';
import { pastStep, wayBack, wayBackWords, whyNotAll } from '../../app/undo.ts';
import { Confirm, say } from '../../ui/index.ts';
import { deed } from './history.ts';

export function usePastUndo(): { ask: (a: Activity) => Promise<void>; waitingFor: Activity | null; question: ReactNode } {
  const { backend } = useSession();
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const now = useNow();
  const [asked, setAsked] = useState<{ a: Activity; past: PastChange | null } | null>(null);
  const { a, past } = asked ?? {};

  const ask = async (a: Activity): Promise<void> => {
    setAsked({ a, past: null });
    let past: PastChange | null = null;
    try {
      const all = await backend.pastChange(site.id, a.id);
      const step = pastStep(a, all);
      const way = wayBack(step, store.getState().site);
      if (way.ops.length) past = all;
      else { const { text, isAll } = wayBackWords(step, way, false); say(text, { about: 'change', tone: isAll ? 'plain' : 'bad' }); }
    } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); }
    setAsked((x) => (x?.a === a ? past && { a, past } : x)); // unless another one has been pressed meanwhile
  };

  const why = useMemo(() => (a && past ? whyNotAll(wayBack(pastStep(a, past), site)) : ''), [a, past, site]);
  return {
    ask,
    waitingFor: a && !past ? a : null,
    question: a && past && (
      <Confirm title="Undo this change?" action="Undo it" danger={false} onYes={() => { void store.getState().undoPast(a, past); }} onClose={() => setAsked(null)}>
        {`${capital(ago(a.at, now))}, ${a.who} ${deed(a.text)}`.replace(/(?<![.!?…])$/, '.')}{why && ` Not all of that can be undone any more. ${why}`}
      </Confirm>
    ),
  };
}
