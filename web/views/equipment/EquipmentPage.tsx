// Every kind of gear Farend can draw, and a workshop for making your own.
import { Plus } from 'lucide-react';
import { useMemo } from 'react';
import { useLocation, useSearch } from 'wouter';
import { LIBRARY } from '../../../shared/library/index.ts';
import type { Template } from '../../../shared/schema.ts';
import { useSession } from '../../app/session.tsx';
import { Button, ButtonLink, Empty, Page, Waiting, useTitle } from '../../ui/index.ts';
import { readAddress, writeAddress, type At, type Browse } from './address.ts';
import { BringIn } from './BringIn.tsx';
import { LeftOnBench } from './LeftOnBench.tsx';
import { StartPage } from './StartPage.tsx';
import { startAt } from './starts.ts';
import { TypePage } from './TypePage.tsx';
import { useMine, type Mine } from './useMine.ts';
import { useReturn } from './useReturn.ts';
import { Wall } from './Wall.tsx';
import { Workshop } from './Workshop.tsx';

export function EquipmentPage() {
  const search = useSearch();
  const { browse, at } = useMemo(() => readAddress(search), [search]);
  const mine = useMine();
  const types = useMemo(() => [...(mine.types ?? []), ...LIBRARY], [mine.types]);
  useReturn(at);
  if (at.at === 'see') {
    const t = types.find((x) => x.id === at.id);
    return t ? <TypePage key={t.id} t={t} browse={browse} mine={mine} /> : <Missing browse={browse} mine={mine} />;
  }
  if (at.at === 'wall') return <Guide types={types} browse={browse} mine={mine} />;
  return <Making at={at} types={types} browse={browse} mine={mine} />;
}

/** Everything about making and changing equipment, for the people who may. */
function Making({ at, types, browse, mine }: { at: Exclude<At, { at: 'wall' | 'see' }>; types: Template[]; browse: Browse; mine: Mine }) {
  const { user, can } = useSession();
  const all = <ButtonLink to={writeAddress(browse)}>See all equipment</ButtonLink>;
  if (!user) return <Waiting>Opening the workshop</Waiting>;
  if (!can('editor')) return <Empty alone title="Only editors can make equipment" actions={all}>You can look through everything Farend can draw. If you need to add something, ask an admin to make you an editor.</Empty>;
  if (at.at === 'start') return <StartPage types={types} browse={browse} mine={mine} />;
  const id = at.at === 'make' ? at.from : at.id;
  const from = at.at === 'make' ? startAt(types, id) : types.find((t) => t.id === id);
  if (!from) return <Missing browse={browse} mine={mine} />;
  if (at.at === 'change' && !from.custom) {
    return <Empty alone title="That one comes with Farend, so it can’t be changed" actions={<><ButtonLink look="solid" to={writeAddress(browse, { at: 'make', from: id })}>Start from this one</ButtonLink>{all}</>}>Make your own from it instead, and change whatever you like.</Empty>;
  }
  return <Workshop key={`${at.at} ${id}`} at={at.at} from={from} types={types} browse={browse} mine={mine} />;
}

function Guide({ types, browse, mine }: { types: Template[]; browse: Browse; mine: Mine }) {
  const { can } = useSession();
  const [, go] = useLocation();
  const maker = can('editor');
  useTitle('Equipment');
  return (
    <Page title="Equipment" width="full" intro={maker ? 'Every type Farend can draw. Pick one to see its ports up close, or make your own.' : 'Every type Farend can draw. Pick one to see its ports up close.'}
      actions={maker && <><BringIn mine={mine} onIn={(t) => go(writeAddress(browse, { at: 'see', id: t.id }))} /><ButtonLink look="main" icon={<Plus size={17} />} to={writeAddress(browse, { at: 'start' })}>Make your own</ButtonLink></>}>
      {maker && <LeftOnBench types={types} browse={browse} mine={mine} />}
      <Wall types={types} browse={browse} mine={mine} />
    </Page>
  );
}

/** A type that isn't in the library: still being fetched, out of reach, or gone. */
function Missing({ browse, mine }: { browse: Browse; mine: Mine }) {
  const all = <ButtonLink to={writeAddress(browse)}>See all equipment</ButtonLink>;
  if (mine.problem) return <Empty alone title="That type couldn’t be fetched" actions={<><Button look="main" onClick={() => void mine.reload()}>Try again</Button>{all}</>}>{mine.problem.message}</Empty>;
  if (!mine.types) return <Waiting>Fetching that type</Waiting>;
  return <Empty alone title="That type isn’t here" actions={all}>Someone may have removed it. Sites that use it keep their own copy, so nothing there has changed.</Empty>;
}
