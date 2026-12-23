// Choosing what to begin from. Nearly everything is a little like something that is already here.
import { useMemo } from 'react';
import { useLocation } from 'wouter';
import type { Template } from '../../../shared/schema.ts';
import { ButtonLink, useTitle } from '../../ui/index.ts';
import { writeAddress, type Browse } from './address.ts';
import { BringIn } from './BringIn.tsx';
import { Head } from './Head.tsx';
import { LeftOnBench } from './LeftOnBench.tsx';
import { Piece } from './Shelves.tsx';
import { startsIn } from './starts.ts';
import p from './type.module.css';
import type { Mine } from './useMine.ts';
import w from './wall.module.css';
import s from './workshop.module.css';

export function StartPage({ types, browse, mine }: { types: Template[]; browse: Browse; mine: Mine }) {
  useTitle('Make your own equipment');
  const [, go] = useLocation();
  const starts = useMemo(() => startsIn(types), [types]);
  return (
    <div className={p.page}>
      <Head back="All equipment" backTo={writeAddress(browse)} title="Make your own">Start from the closest thing, then change what’s different.</Head>
      <LeftOnBench types={types} browse={browse} mine={mine} />
      <div className={w.wall}>
        <div className={w.scaled}>
          <ul className={w.shelf}>{starts.map(({ t, name, about }) => <Piece key={t.id} t={t} to={writeAddress(browse, { at: 'make', from: t.id })} named={false} name={name} about={about} />)}</ul>
        </div>
      </div>
      <div className={s.otherWays}>
        <p>Is one in the library closer? Open it there and choose ‘Start from this one’.</p><ButtonLink to={writeAddress(browse)}>Look through the library</ButtonLink>
        <p>Has someone sent you theirs? It comes as a small file.</p><BringIn mine={mine} onIn={(t) => go(writeAddress(browse, { at: 'see', id: t.id }))} />
      </div>
    </div>
  );
}
