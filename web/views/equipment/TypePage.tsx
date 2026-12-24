// One type of equipment up close: both sides large, every port named, its real size, and who has one.
import { Copy, Download, Ellipsis, ExternalLink, Pencil, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { portsOf } from '../../../shared/faceplate.ts';
import type { PortGroup, Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS, capital, fileName } from '../../../shared/words.ts';
import { useSession } from '../../app/session.tsx';
import type { Jack } from '../../draw/Face.tsx';
import { across, boxesOf, type Side } from '../../draw/flat.ts';
import { Socket } from '../../draw/Socket.tsx';
import { Button, ButtonLink, Fact, Facts, IconButton, Menu, MenuItem, MenuRule, Tape, saveFile, useTitle } from '../../ui/index.ts';
import { writeAddress, type Browse } from './address.ts';
import { Across, BigFace, Up, topOf } from './BigFace.tsx';
import { safeSource, writeFile } from './file.ts';
import { drawnBoth } from './folds.ts';
import { fullName, goesWords, groupAbout, groupWords, mm, namesOf, portWords, sizeWords } from './glance.ts';
import { Head } from './Head.tsx';
import s from './type.module.css';
import { UsedBy } from './UsedBy.tsx';
import type { Mine } from './useMine.ts';
import { useRoom } from './useRoom.ts';

const PLAIN: Jack = { plug: null, light: null };
const SHOWN: Jack = { plug: null, light: null, state: 'followed' };
const PICKED: Jack = { plug: null, light: null, state: 'selected' };
const SIDES: { side: Side; name: string }[] = [{ side: 'front', name: 'Front' }, { side: 'rear', name: 'Back' }];
const paintName = (t: Template): string => capital(t.finish);

export function TypePage({ t, browse, mine }: { t: Template; browse: Browse; mine: Mine }) {
  useTitle(fullName(t));
  const { can } = useSession();
  const [, go] = useLocation();
  const remove = async () => { if (await mine.remove(t)) go(writeAddress(browse)); };
  const save = () => saveFile(fileName(fullName(t), '.json', 'equipment'), writeFile(t), 'application/json');
  const start = writeAddress(browse, { at: 'make', from: t.id });
  return (
    <article className={s.page}>
      <Head back="All equipment" backTo={writeAddress(browse)} title={t.model} actions={(
        <>
          {(!t.custom || !can('editor')) && <Button icon={<Download size={16} />} onClick={save}>Save as a file</Button>}
          {can('editor') && (t.custom
            ? <ButtonLink look="solid" icon={<Pencil size={16} />} to={writeAddress(browse, { at: 'change', id: t.id })}>Change it</ButtonLink>
            : <ButtonLink look="solid" to={start}>Start from this one</ButtonLink>)}
          {can('editor') && t.custom && (
            <Menu label="More to do" align="end" button={<IconButton look="line" icon={<Ellipsis size={19} />} label="More" />}>
              <MenuItem icon={<Copy size={16} />} to={start}>Start another from it</MenuItem>
              <MenuItem icon={<Download size={16} />} onSelect={save}>Save as a file</MenuItem>
              <MenuRule />
              <MenuItem icon={<Trash2 size={16} />} bad onSelect={() => void remove()}>Remove it</MenuItem>
            </Menu>
          )}
        </>
      )}>
        {DEVICE_KINDS[t.kind].one}{t.maker && ` made by ${t.maker}`}{t.custom ? ', drawn by someone here' : !t.maker && ', for when the exact model isn’t in the library'}
      </Head>
      <Sides t={t} />
    </article>
  );
}

function Sides({ t }: { t: Template }) {
  const [ref, width] = useRoom<HTMLDivElement>();
  const [over, setOver] = useState<string | null>(null);
  const [port, setPort] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const ports = portsOf(t);
  const now = ports.get(over ?? port ?? '');
  const jack = useMemo(() => (id: string): Jack => (id === port ? PICKED : group !== null && ports.get(id)?.group.id === group ? SHOWN : PLAIN), [port, group, ports]);
  const upright = width > 700;
  const how = width ? drawnBoth(t, { front: across(t, 'front'), rear: across(t, 'rear') }, width, upright ? 72 : 0, 40) : null;
  // Beside each other they stand level, even when only one has names printed above it.
  const level = how?.beside ? Math.max(topOf(t, 'front', how.front.scale), topOf(t, 'rear', how.rear.scale)) : 0;
  const pickable = SIDES.find(({ side }) => boxesOf(t, side).length > 0)?.side;
  return (
    <>
      <div ref={ref} className={s.sides} data-beside={how?.beside || undefined}>
        {how && SIDES.map(({ side, name }) => {
          const boxes = boxesOf(t, side);
          const whole = how[side].strips.length === 1;
          const here = now && boxes.some((b) => b.id === now.id);
          const top = topOf(t, side, how[side].scale);
          return (
            <figure key={side}>
              <div className={s.measured}>
                <BigFace t={t} side={side} how={how[side]} head={Math.max(0, level - top)} jack={jack} onOver={setOver} onPort={(id) => setPort((was) => (was === id ? null : id))}
                  label={`${name} of the ${fullName(t)}. ${boxes.length ? listAloud(t, side) : 'No ports on this side.'}`} />
                {side === 'front' && whole && upright && <Up height={t.height * how.front.scale} top={Math.max(level, top)}>{mm(t.height)} mm</Up>}
              </div>
              {side === 'front' && whole && <Across width={t.width * how.front.scale}>{mm(t.width)} mm</Across>}
              <figcaption>
                <strong>{name}</strong>
                {here ? <span className={s.reading}><Tape>{now.label}</Tape>{portWords(1, now.kind, now.group.speed).slice(2)}{groupAbout(t, now.group) && `, ${groupAbout(t, now.group)}`}</span>
                  : <span className="quiet">{!boxes.length ? 'No ports on this side' : side === pickable ? 'Pick a port to see what it is' : throughPanel(t) ? 'The same jacks from behind, where the cables from the walls come in' : ''}</span>}
              </figcaption>
            </figure>
          );
        })}
      </div>
      <div className={s.about}>
        <section aria-labelledby="ports-title" className={s.ports}>
          <h2 id="ports-title">Ports</h2>
          {t.groups.length === 0 && <p className="quiet">Nothing plugs into this.</p>}
          {SIDES.map(({ side }) => ({ side, groups: t.groups.filter((g) => g.face === side) })).filter((x) => x.groups.length > 0).map(({ side, groups }) => (
            <div key={side} className={s.group}>
              <h3>{side === 'front' ? 'On the front' : 'On the back'}</h3>
              <ul>{groups.map((g) => <li key={g.id}><GroupLine t={t} g={g} on={group === g.id} onOn={(on) => setGroup(on ? g.id : null)} /></li>)}</ul>
            </div>
          ))}
        </section>
        <section aria-labelledby="about-title">
          <h2 id="about-title">About it</h2>
          <Facts>
            <Fact name="Size">{sizeWords(t)}</Fact>
            <Fact name="Where it goes">{goesWords(t)}</Fact>
            <Fact name="Paint">{paintName(t)}</Fact>
            <Fact name="Checked at">{safeSource(t.source) && <a href={t.source} target="_blank" rel="noreferrer" className={s.out}>{new URL(t.source).hostname.replace(/^www\./, '')}<ExternalLink size={13} aria-hidden="true" /><span className="only-read-aloud"> (opens in a new tab)</span></a>}</Fact>
            <Fact name="Used by"><UsedBy id={t.id} /></Fact>
          </Facts>
        </section>
      </div>
    </>
  );
}

/** A patch panel is one row of jacks seen from both sides. */
const throughPanel = (t: Template): boolean => t.kind === 'patch-panel' && !t.groups.some((g) => g.face === 'rear');
const listAloud = (t: Template, side: Side): string => t.groups.filter((g) => throughPanel(t) || g.face === side).map(groupWords).join('. ');

/** One group of ports in words. Resting on it, or pressing it, shows which ones they are on the drawing. */
function GroupLine({ t, g, on, onOn }: { t: Template; g: PortGroup; on: boolean; onOn: (on: boolean) => void }) {
  const about = groupAbout(t, g);
  return (
    <button type="button" className={s.line} data-on={on || undefined} onPointerEnter={(e) => { if (e.pointerType === 'mouse') onOn(true); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') onOn(false); }}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onOn(true); }} onBlur={() => onOn(false)} onClick={() => onOn(true)}>
      <Socket kind={g.kind} />
      <span className={s.names}>{namesOf(g).map((n) => <Tape key={n}>{n}</Tape>)}</span>
      <span className={s.lineText}><span>{portWords(g.count, g.kind, g.speed)}</span>{about && <span className="quiet">{about}</span>}</span>
    </button>
  );
}
