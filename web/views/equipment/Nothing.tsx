// The wall with nothing on it: why, and the way out.
import { useLocation } from 'wouter';
import type { Template } from '../../../shared/schema.ts';
import { DEVICE_KINDS, count } from '../../../shared/words.ts';
import { useSession } from '../../app/session.tsx';
import { Button, ButtonLink, Empty } from '../../ui/index.ts';
import { EVERYTHING, writeAddress, type Browse } from './address.ts';
import { BringIn } from './BringIn.tsx';
import type { Less } from './search.ts';
import type { Mine } from './useMine.ts';
import { makerName } from './wall.ts';

type NothingProps = {
  browse: Browse; asked: string; mine: Mine;
  /** How many answer the search in other kinds or from other makers. */
  spare: number;
  /** The search without the words that fit nothing. */
  less: Less | null;
  onAsk: (text: string, byKey: boolean) => void;
};
export function Nothing({ browse, asked, spare, less, mine, onAsk }: NothingProps) {
  const [, go] = useLocation();
  const { can } = useSession();
  const text = asked.trim();
  const kinds = browse.kind ? DEVICE_KINDS[browse.kind].many : '';
  const make = can('editor') && <ButtonLink to={writeAddress(browse, { at: 'start' })}>Make your own</ButtonLink>;
  const wider = <Button onClick={() => go(writeAddress({ ...EVERYTHING, find: text, as: browse.as }))}>Look through everything</Button>;
  if (text) {
    return spare > 0 ? (
      <Empty title={`Nothing here like ‘${text}’`} actions={wider}>{`There ${spare === 1 ? 'is one' : `are ${count(spare, 'type').replace(/ .*/, '')}`} among ${browse.kind && browse.maker ? 'other kinds and makers' : browse.kind ? 'other kinds of equipment' : 'other makers'}.`}</Empty>
    ) : (
      <Empty title={`Nothing like ‘${text}’`} actions={<>
        {less && <Button onClick={(e) => onAsk(less.text, e.detail === 0)}>Look for ‘{less.text}’</Button>}
        <Button onClick={(e) => onAsk('', e.detail === 0)}>Clear the search</Button>
        {make}
      </>}>
        {less ? `There ${less.n === 1 ? 'is one type' : `are ${count(less.n, 'type')}`} like ‘${less.text}’.` : 'Try fewer words, or what it has to have, such as ‘24 poe’ or ‘sfp+’.'}
        {can('editor') && ' If Farend doesn’t know yours yet, you can draw it yourself in a minute or two.'}
      </Empty>
    );
  }
  if (browse.maker === 'mine' && !mine.types?.length) {
    return (
      <Empty title="Nothing made here yet" actions={can('editor') && <>{make}<BringIn mine={mine} onIn={(t: Template) => go(writeAddress(browse, { at: 'see', id: t.id }))} /></>}>
        Equipment that people here draw for themselves goes on this shelf, ready to put in any rack.
      </Empty>
    );
  }
  return <Empty title={kinds ? `No ${kinds.toLowerCase()} ${browse.maker ? `under ‘${makerName(browse.maker)}’` : 'here'}` : `Nothing under ‘${makerName(browse.maker)}’`} actions={wider}>It may be there under another kind or maker.</Empty>;
}
