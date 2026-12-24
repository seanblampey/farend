// Something someone began in the workshop and walked away from.
import { useEffect } from 'react';
import type { Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS } from '../../../shared/words.ts';
import { useSession } from '../../app/session.tsx';
import { sideToShow } from '../../draw/flat.ts';
import { Button, ButtonLink, say } from '../../ui/index.ts';
import { writeAddress, type Browse } from './address.ts';
import { Gear } from './Gear.tsx';
import { fullName } from './glance.ts';
import { EMPTY_CASE, startAt } from './starts.ts';
import { dropUnfinished, keepUnfinished, rehomeUnfinished, useUnfinished, type Unfinished } from './unfinished.ts';
import type { Mine } from './useMine.ts';
import s from './wall.module.css';

/** What to call it while it may not have a name yet. */
export const working = (u: Unfinished): string => (u.t.model.trim() ? `‘${fullName(u.t)}’` : `the ${DEVICE_KINDS[u.t.kind].one.toLowerCase()} you were making`);

export function LeftOnBench({ types, browse, mine }: { types: Template[]; browse: Browse; mine: Mine }) {
  const { backend } = useSession();
  const left = useUnfinished(backend.mode);
  // Once it is known what is here, nothing is left leading to a type that has gone.
  useEffect(() => { if (mine.types) rehomeUnfinished(backend.mode, (id) => !!startAt(types, id), EMPTY_CASE.id); }, [backend.mode, mine.types, types]);
  if (!left.length) return null;
  const throwAway = (u: Unfinished) => {
    dropUnfinished(backend.mode, u);
    say(u.at === 'make' ? `Threw away ${working(u)}` : `Forgot the changes to ${working(u)}`, { action: { label: 'Undo', run: () => keepUnfinished(backend.mode, u) } });
  };
  return (
    <ul className={s.left} aria-label="Left on the bench">
      {left.map((u) => (
        <li key={`${u.at} ${u.id}`}>
          <span style={{ width: Math.min(150, (34 * u.t.width) / u.t.height) }} aria-hidden="true"><svg viewBox={`-1 -1 ${u.t.width + 2} ${u.t.height + 2}`}><Gear template={u.t} side={sideToShow(u.t)} /></svg></span>
          <p>You haven’t finished {u.at === 'change' && 'changing '}{working(u)}</p>
          <div className={s.leftDo}>
            <ButtonLink size="small" look="solid" to={writeAddress(browse, u.at === 'make' ? { at: 'make', from: u.id } : { at: 'change', id: u.id })}>Carry on</ButtonLink>
            <Button size="small" look="plain" onClick={() => throwAway(u)}>{u.at === 'make' ? 'Throw it away' : 'Forget the changes'}</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
