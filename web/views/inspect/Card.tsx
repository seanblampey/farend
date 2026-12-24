// The top of every card, and the bits of a record that work the same for devices and cables.
import { ChevronLeft, Ellipsis, Flag, Link2, Printer, Trash2, X } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Target } from '../../../shared/live.ts';
import type { Status } from '../../../shared/schema.ts';
import { useSession } from '../../app/session.tsx';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { passOn, printLink, siteLink, type Section, type Sheet } from '../../app/where.ts';
import { Button, ButtonLink, IconButton, Menu, MenuItem, MenuRule, TextInput, say, writeClipboard } from '../../ui/index.ts';
import { viewOf } from '../rack/views.ts';
import s from './inspect.module.css';
import { SidePanel, type SheetSize } from './SidePanel.tsx';

type Frame = {
  section: Section;
  size: SheetSize;
  onSize: (s: SheetSize) => void;
  back: { label: string; go: () => void } | null;
  close: (() => void) | null;
  /** Moves the 3D view to something. Only on the rack page. */
  zoomTo?: (t: Target) => void;
};
export const FrameContext = createContext<Frame | null>(null);
export function useFrame(): Frame {
  const f = useContext(FrameContext);
  if (!f) throw new Error('A card has to be inside the Inspector');
  return f;
}

type CardProps = { subject: string; icon?: ReactNode; title: string; sub?: ReactNode; menu?: ReactNode; children?: ReactNode };
export function Card({ subject, icon, title, sub, menu, children }: CardProps) {
  const f = useFrame();
  return (
    <SidePanel label={title} subject={subject} size={f.size} onSize={f.onSize} head={(
      <div className={s.head}>
        {f.back && <button type="button" className={s.back} onClick={f.back.go}><ChevronLeft size={15} aria-hidden="true" /><span className="clip">Back to {f.back.label}</span></button>}
        <div className={s.headMain}>
          {icon && <span className={s.headIcon}>{icon}</span>}
          <div className={s.headText}><h2>{title}</h2>{sub && <div className={s.sub}>{sub}</div>}</div>
          <div className={s.headButtons}>{menu}{f.close && <IconButton icon={<X size={18} />} label="Close" onClick={f.close} />}</div>
        </div>
      </div>
    )}>
      {children}
    </SidePanel>
  );
}

/** 'Zoom to it' beside the rack, 'Show in the rack' everywhere else. Nothing for a television in the lounge that no lead in a rack goes to. */
export function Find({ to }: { to: Target }) {
  const { zoomTo, section } = useFrame();
  const site = useSite((x) => x.site);
  const { id } = site;
  if ((section === 'rack' && !zoomTo) || !viewOf(site, to)) return null; // the flat drawing already shows all of it
  return zoomTo ? <Button size="small" onClick={() => zoomTo(to)}>Zoom to it</Button> : <ButtonLink size="small" to={siteLink(id, 'rack', to)}>Show in the rack</ButtonLink>;
}

type Print = { sheet: Sheet; words: string };
type MoreMenuProps = { of: Target; flagged?: boolean; onFlag?: () => void; onRemove?: () => void; removeWords?: string; /** What can be printed about it. */ prints?: (Print | false)[]; children?: ReactNode };
/** The three-dot menu. `children` go first; flagging, copying a link, printing and removing are the same everywhere. */
export function MoreMenu({ of, flagged, onFlag, onRemove, removeWords, prints = [], children }: MoreMenuProps) {
  const id = useSite((x) => x.site.id);
  const canEdit = useCanEdit();
  const { section } = useFrame();
  const visiting = useSession().backend.mode === 'shared';
  const copy = async () => {
    if (await writeClipboard(passOn(location.href, { siteId: id, section, at: of }, visiting), 'The address of this page is the link, so copy that instead.')) say('Link copied');
  };
  return (
    <Menu label="More to do" align="end" button={<IconButton icon={<Ellipsis size={19} />} label="More" />}>
      {canEdit && children}
      {canEdit && onFlag && !flagged && <MenuItem icon={<Flag size={16} />} onSelect={onFlag}>Flag it for a look</MenuItem>}
      <MenuItem icon={<Link2 size={16} />} onSelect={() => void copy()}>Copy a link to this</MenuItem>
      {!visiting && prints.map((p) => p && <MenuItem key={p.sheet} icon={<Printer size={16} />} to={printLink(id, p.sheet, of)}>{p.words}</MenuItem>)}
      {canEdit && onRemove && <><MenuRule /><MenuItem icon={<Trash2 size={16} />} bad onSelect={onRemove}>{removeWords}</MenuItem></>}
    </Menu>
  );
}

/** Says when a record is flagged or nobody has confirmed it yet, and lets an editor settle it. `onSet` gets the words for the message as well. */
export function Settle({ status, flag, onSet, flagging, onDone }: { status: Status; flag: string; onSet: (p: { status: Status; flag: string }, said: string) => void; flagging: boolean; onDone: () => void }) {
  const canEdit = useCanEdit();
  const [why, setWhy] = useState('');
  if (flagging) {
    return (
      <form className={s.flagForm} onSubmit={(e) => { e.preventDefault(); onSet({ status: 'flagged', flag: why.trim() }, 'Flagged'); setWhy(''); onDone(); }}>
        <label htmlFor="flag-why">What needs a look?</label>
        <TextInput id="flag-why" value={why} maxLength={160} autoFocus onChange={(e) => setWhy(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }} />
        <div className={s.buttons}><Button type="submit" size="small" look="solid">Flag it</Button><Button size="small" look="plain" onClick={onDone}>Cancel</Button></div>
      </form>
    );
  }
  if (status === 'flagged') {
    return <div className={s.flagged}><Flag size={15} aria-hidden="true" /><p>{flag || 'Flagged for a look'}</p>{canEdit && <Button size="small" look="solid" onClick={() => onSet({ status: 'confirmed', flag: '' }, 'Marked as sorted')}>Sorted</Button>}</div>;
  }
  if (status === 'to-confirm') {
    return <div className={s.unsure}><p>Nobody has confirmed that this is right.</p>{canEdit && <Button size="small" onClick={() => onSet({ status: 'confirmed', flag: '' }, 'Confirmed')}>Confirm it</Button>}</div>;
  }
  return null;
}
