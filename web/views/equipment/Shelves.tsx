// Gear standing on shelves, all at one scale, sorted into bays by kind.
import { Fragment, memo, useMemo } from 'react';
import { Link } from 'wouter';
import type { Template } from '../../../shared/schema.ts';
import { sideToShow } from '../../draw/flat.ts';
import { portLines, sizeLine } from './glance.ts';
import { Picture } from './Picture.tsx';
import s from './wall.module.css';
import { bays, cutDown, isWide } from './wall.ts';

export const Shelves = memo(function Shelves({ types, searched, linkTo }: { types: Template[]; /** Keeps the best answers first instead of sorting by maker. */ searched: boolean; linkTo: (id: string) => string }) {
  const wall = useMemo(() => bays(types, searched), [types, searched]);
  return wall.map((bay) => (
    <section key={bay.kind} className={s.bay} aria-labelledby={`bay-${bay.kind}`}>
      <div className={s.bayHead}><h2 id={`bay-${bay.kind}`}>{bay.title}</h2><span>{bay.n}</span></div>
      {bay.shelves.map((shelf) => (
        <div key={shelf.title}>
          {shelf.title && <h3 className={s.maker}>{shelf.title}</h3>}
          <ul className={s.shelf}>{shelf.types.map((t) => <Piece key={t.id} t={t} to={linkTo(t.id)} named={!shelf.title || t.custom} />)}</ul>
        </div>
      ))}
    </section>
  ));
});

const Facts = ({ line }: { line: string }) => line.split(', ').map((fact, i, all) => <Fragment key={fact}>{i > 0 && ' '}<span className={s.fact}>{fact}{i < all.length - 1 && ','}</span></Fragment>);

export const Piece = memo(function Piece({ t, to, named, name = t.model, about }: { t: Template; to: string; /** Say who makes it, when the shelf doesn't. */ named: boolean; name?: string; /** Said instead of its ports and size. */ about?: string }) {
  return (
    <li className={s.piece} data-wide={isWide(t) || undefined}>
      <Link to={to} className={s.pick} data-type={t.id}>
        <Picture t={t} />
        <span className={s.ticket}>
          <span className={s.name}>{name}</span>
          {named && t.maker && <span>{t.maker}</span>}
          {about ? <span>{about}</span> : (
            <>
              {portLines(t).map((l) => <span key={l}><Facts line={l} /></span>)}
              <span className={s.size}><Facts line={`${sizeLine(t)}${sideToShow(t) === 'rear' ? ', seen from the back' : ''}${cutDown(t) ? ', cut short to fit here' : ''}`} /></span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
});
