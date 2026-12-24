// Who changed what, newest first, and a way back from it.
import { Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import type { Activity } from '../../../shared/schema.ts';
import { count } from '../../../shared/words.ts';
import type { BackendError } from '../../app/backend.ts';
import { asBackendError, useSession } from '../../app/session.tsx';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { timeOfDay, useNow } from '../../app/time.ts';
import { siteLink } from '../../app/where.ts';
import { Bone, Busy, Button, Empty, IconButton, Page, useTitle } from '../../ui/index.ts';
import { Pick } from './Finding.tsx';
import { PAGE, addNewest, byDay, deed, mentions, namesIn, whoDidIt } from './history.ts';
import s from './history.module.css';
import { usePastUndo } from './usePastUndo.tsx';

export function HistoryPage() {
  const site = useSite((x) => x.site);
  const now = useNow();
  const h = useHistory();
  const canEdit = useCanEdit();
  const { ask, waitingFor, question } = usePastUndo();
  const [who, setWho] = useState<string | null>(null);
  useTitle(`History, ${site.name}`);
  const people = useMemo(() => whoDidIt(h.entries ?? []), [h.entries]);
  const names = useMemo(() => namesIn(site), [site]);
  const shown = useMemo(() => (h.entries ?? []).filter((a) => !who || a.who === who), [h.entries, who]);
  const days = useMemo(() => byDay(shown, now), [shown, now]);

  return (
    <Page title="History" width="narrow" intro="Every change to this site’s record, and who made it."
      actions={people.length > 1 && <Pick name="Person" any="Everyone" options={people} value={who} onChange={setWho} />}>
      <Steps />
      {!h.entries && (h.problem
        ? <Empty title="The history didn’t load" actions={<Button look="main" onClick={h.again}>Try again</Button>}>{h.problem.message}</Empty>
        : <Bones />)}
      {h.entries?.length === 0 && <Empty title="Nothing has changed yet">Everything anyone adds, moves or removes at {site.name} will be listed here, with their name and the time.</Empty>}
      {days.length > 0 && (
        <div className={s.days} data-can-edit={canEdit || undefined}>
          {days.map((d) => (
            <section key={d.name} aria-label={d.name}>
              <h2>{d.name}</h2>
              <ol>
                {d.entries.map((a) => (
                  <li key={a.id} data-new={h.arrived.has(a.id) || undefined}>
                    <time dateTime={a.at}>{timeOfDay(a.at)}</time>
                    <p id={`change-${a.id}`}><b>{a.who}</b> {mentions(deed(a.text), names).map((x, i) => (typeof x === 'string' ? x : <Link key={i} to={siteLink(site.id, x.to.type === 'rack' ? 'rack' : 'devices', x.to)}>{x.text}</Link>))}</p>
                    {canEdit && a.canUndo && <IconButton icon={waitingFor === a ? <Busy /> : <Undo2 size={16} />} label="Undo this" aria-describedby={`change-${a.id}`} onClick={() => void ask(a)} />}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
      {h.entries && h.entries.length > 0 && <Older h={h} found={shown.length} who={who} />}
      {question}
    </Page>
  );
}

/** Your own latest step on this visit, and the quick way back from it. Everything else in the list has a button of its own, for as long as Farend can undo it. */
function Steps() {
  const undos = useSite((x) => x.undos);
  const redos = useSite((x) => x.redos);
  const undo = useSite((x) => x.undo);
  const redo = useSite((x) => x.redo);
  const [last, more, back] = [undos.at(-1), undos.length - 1, redos.at(-1)];
  // A button that has just run out takes the keyboard with it, so the other one gets it.
  const box = useRef<HTMLElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (pressed.current && document.activeElement?.matches('body, :disabled')) box.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    pressed.current = false;
  }, [undos, redos]);
  const press = (go: () => Promise<void>) => () => { pressed.current = true; void go(); };
  if (!last && !back) return null;
  return (
    <section ref={box} className={s.steps} aria-label="Your own latest changes">
      {/* This line stays when there is nothing left to undo. Otherwise 'Do it again' would slide under the pointer of someone clicking Undo twice. */}
      <div>
        {last ? <p><span className="quiet">Your last change</span>{last.label}{more > 0 && <span className="quiet">You can undo {count(more, 'more change')} after this one</span>}</p>
          : <p><span className="quiet">Everything you changed on this visit has been undone</span></p>}
        <Button icon={<Undo2 size={16} />} disabled={!last} onClick={press(undo)}>Undo</Button>
      </div>
      {back && (
        <div>
          <p><span className="quiet">You undid</span>{back.label}</p>
          <Button icon={<Redo2 size={16} />} onClick={press(redo)}>Do it again</Button>
        </div>
      )}
    </section>
  );
}

/** Pages of older changes. With one person picked, a run of pages without them stops the loading, so it never runs on for ever unseen. */
const MOST_BARREN = 5;
function Older({ h, found, who }: { h: History; found: number; who: string | null }) {
  const end = useRef<HTMLDivElement>(null);
  const barren = useRef({ who, found, pages: 0 });
  const [resting, setResting] = useState(false);
  const { more, loading, trouble, older } = h;
  if (barren.current.who !== who || barren.current.found !== found) { barren.current = { who, found, pages: 0 }; if (resting) setResting(false); }
  const size = h.entries?.length;
  useEffect(() => {
    const el = end.current;
    if (!el || !more || loading || trouble || resting) return;
    const watch = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      if (++barren.current.pages > MOST_BARREN) setResting(true); else void older();
    }, { rootMargin: '600px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [more, loading, trouble, resting, older, size]);
  return (
    <div ref={end} className={s.end} role="status">
      {trouble ? <><p>Older changes didn’t load. {trouble.message}</p><Button size="small" onClick={() => void older()}>Try again</Button></>
        : resting ? <><p>Nothing from {who} in the last {count(h.entries?.length ?? 0, 'change')}.</p><Button size="small" onClick={() => { barren.current.pages = 0; setResting(false); }}>Look further back</Button></>
          : more ? <p><Busy />Loading older changes</p>
            : <p>{who && !found ? `Nothing here from ${who}.` : 'That is everything, back to the start.'}</p>}
    </div>
  );
}

type History = ReturnType<typeof useHistory>;
function useHistory() {
  const { backend } = useSession();
  const id = useSite((x) => x.site.id);
  const version = useSite((x) => x.site.version);
  const saving = useSite((x) => x.saving);
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [problem, setProblem] = useState<BackendError | null>(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [trouble, setTrouble] = useState<BackendError | null>(null);
  const [tries, setTries] = useState(0);
  /** What has come in since the page was opened, so it can be shown arriving. */
  const arrived = useRef(new Set<number>());
  const have = useRef(entries);
  have.current = entries;

  // Runs when the page opens, and again whenever the record changes, whoever changed it.
  useEffect(() => {
    if (saving && have.current) return; // the change being saved isn't in the history yet
    let current = true;
    backend.activity(id).then((newest) => {
      if (!current) return;
      const before = have.current;
      if (before) {
        const known = new Set(before.map((a) => a.id));
        for (const a of newest) if (!known.has(a.id)) arrived.current.add(a.id);
      }
      // Starting again from the newest page means there are older ones to fetch once more.
      if (!before?.length || addNewest(before, newest) === newest) setMore(newest.length >= PAGE);
      setEntries((now) => addNewest(now ?? [], newest));
      setProblem(null);
    }, (e) => { if (current) setProblem(asBackendError(e)); });
    return () => { current = false; };
  }, [backend, id, version, saving, tries]);

  const older = useCallback(async () => {
    const oldest = have.current?.at(-1);
    if (!oldest) return;
    setLoading(true);
    setTrouble(null);
    try {
      const page = await backend.activity(id, oldest.id);
      if (have.current?.at(-1)?.id !== oldest.id) return; // the list started again meanwhile, so this page no longer joins on
      setEntries((now) => [...(now ?? []), ...page]);
      setMore(page.length >= PAGE);
    } catch (e) { setTrouble(asBackendError(e)); } finally { setLoading(false); }
  }, [backend, id]);
  return { entries, problem, more, loading, trouble, older, arrived: arrived.current, again: () => { setProblem(null); setTries((n) => n + 1); } };
}

const Bones = () => (
  <div className={s.bones} role="status" aria-label="Loading the history">
    {[62, 48, 71, 55, 66, 40].map((w) => <div key={w}><Bone width={58} /><Bone width={`${w}%`} /></div>)}
  </div>
);
