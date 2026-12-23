// Where the record and the network disagree, sorted by what to do about it.
import { ChevronDown } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { suggestions, type Suggestion } from '../../../../shared/live.ts';
import { count } from '../../../../shared/words.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useCanEdit, useSite, useSiteStore } from '../../../app/site.tsx';
import { Button, say } from '../../../ui/index.ts';
import { WorthItem } from '../../inspect/Worth.tsx';
import { useKeepPlace } from './keep-place.ts';
import { NewThings } from './NewThings.tsx';
import s from './worth.module.css';
import { addWords, type Group, type GroupId } from './worth.ts';

const WORDS: Record<GroupId, { title: string; about: string }> = {
  fault: { title: 'Needs fixing', about: 'Something here isn’t working the way it should.' },
  new: { title: 'Not in the record', about: 'These are on the network and nobody has written them down.' },
  look: { title: 'Needs checking', about: 'What the network says here isn’t what Farend expected.' },
  tidy: { title: 'Tidying up', about: 'Small things the network knows and the record doesn’t.' },
};
/** More new things than this are easier to go through as a list to tick. */
const A_FEW = 4;

type WorthLookProps = {
  groups: Group[];
  /** New things someone has unticked. */
  skip: ReadonlySet<string>;
  onSkip: (ids: string[], skip: boolean) => void;
  /** Says yes to all of these in one change. */
  onYes: (chosen: Suggestion[], shown: Suggestion[]) => void;
  busy: boolean;
  /** How the button that adds everything new looks. It is hidden while the same one is on screen beside the scan. */
  addLook: 'solid' | 'main' | 'hidden';
};
export function WorthLook({ groups, skip, onSkip, onYes, busy, addLook }: WorthLookProps) {
  const canEdit = useCanEdit();
  const box = useRef<HTMLElement>(null);
  useKeepPlace(box, busy);
  return (
    <section ref={box} className={s.worth} data-roomy aria-labelledby="worth">
      <h2 id="worth" tabIndex={-1}>Worth a look</h2>
      {!groups.length && <p className={s.nothing}>Nothing right now. After every scan Farend compares the network with the record, and anything that disagrees turns up here.</p>}
      {groups.map(({ id, items }) => {
        const isList = id === 'new' && items.length > A_FEW;
        const chosen = id === 'new' ? items.filter((x) => !skip.has(x.id)) : items;
        // What someone has just unticked stays here, one by one. A button for all of it would turn up right where they last pressed.
        const isWhole = isList || chosen.length === items.length;
        const canYes = canEdit && items.length > 1 && isWhole && (id === 'new' || id === 'tidy') && items.some((x) => x.ops.length > 0);
        const look = id === 'new' ? addLook : 'solid';
        return (
          <GroupView key={id} id={id} action={canYes && (
            <Button look={look === 'main' ? 'main' : 'solid'} className={look === 'hidden' ? s.away : undefined} busy={busy} disabled={!chosen.length} onClick={() => onYes(chosen, items)}>
              {id === 'new' ? addWords(chosen.length, items.length) : items.length === 2 ? 'Update both' : `Update all ${items.length}`}
            </Button>
          )}>
            {isList ? <NewThings items={items} skip={skip} onSkip={onSkip} /> : <ul className={s.items} data-list={id}>{items.map((x) => <WorthItem key={x.id} it={x} />)}</ul>}
          </GroupView>
        );
      })}
      <SaidNo />
    </section>
  );
}

function GroupView({ id, action, children }: { id: GroupId; action: ReactNode; children: ReactNode }) {
  return (
    <section className={s.group} id={`worth-${id}`} aria-labelledby={`worth-${id}-title`}>
      <div className={s.head}>
        <h3 id={`worth-${id}-title`} tabIndex={-1}>{WORDS[id].title}</h3>
        <p>{WORDS[id].about}</p>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

/** What people have said no to, for changing their mind. Only what is still true is listed. */
function SaidNo() {
  const site = useSite((x) => x.site);
  const live = useSite((x) => x.live);
  const canEdit = useCanEdit();
  const store = useSiteStore();
  const { backend } = useSession();
  const [open, setOpen] = useState(false);
  const list = useMemo(() => {
    if (!live.dismissed.length) return [];
    const no = new Set(live.dismissed);
    return suggestions(site, { ...live, dismissed: [] }).filter((x) => no.has(x.id));
  }, [site, live]);
  if (!list.length) return null;
  const bringBack = async (it: Suggestion): Promise<void> => {
    store.getState().patchLive((l) => ({ ...l, dismissed: l.dismissed.filter((x) => x !== it.id) }));
    try { await backend.dismiss(site.id, it.id, false); } catch (e) { say(asBackendError(e).message, { tone: 'bad' }); await store.getState().reload().catch(() => {}); }
  };
  return (
    <div className={s.saidNo}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{count(list.length, 'thing')} someone said no to<ChevronDown size={16} aria-hidden="true" /></button>
      {open && <ul data-list="no">{list.map((x) => <li key={x.id}><span>{x.title}</span>{canEdit && <Button size="small" onClick={() => void bringBack(x)}>Bring it back</Button>}</li>)}</ul>}
    </div>
  );
}
