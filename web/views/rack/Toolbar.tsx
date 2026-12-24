// The controls under the rack: lights, where you stand, and changing things.
import { Cable, Ellipsis, FileImage, LayoutPanelTop, Maximize, PackagePlus, Pencil, Redo2, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { JACKETS, jacketName } from '../../../shared/words.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { useNarrow } from '../../app/wide.ts';
import { Button, IconButton, LightSwitch, Menu, MenuItem, RackIcon, Segments, useFit } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import s from './rack.module.css';
import { joinWords, type useJoin } from './useJoin.ts';

export type Angle = 'home' | 'front' | 'back';

/** `null` for the angle: the camera has gone up to something. Picking the same one again goes back to the whole of it. */
type Standing = { angle: Angle | null; onAngle: (a: Angle) => void };
const FRONT_BACK: { value: Angle; label: string }[] = [{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }];
const Stand = ({ angle, onAngle, options }: Standing & { options: typeof FRONT_BACK }) => (
  <Segments label="Where you are standing" value={angle} onChange={onAngle} onAgain={angle ? () => onAngle(angle) : undefined} options={options} />
);

/** A button that says what it does where there is room for that. Where there isn't, its tip does, and a screen reader hears it either way. */
const Tool = ({ brief, look = 'plain', icon, name, keys, onClick }: { brief: boolean; look?: 'plain' | 'line'; icon: ReactNode; name: string; keys?: string; onClick: () => void }) => (
  brief ? <IconButton look={look} icon={icon} label={name} keys={keys} onClick={onClick} /> : <Button look={look} icon={icon} onClick={onClick}>{name}</Button>
);

type LookProps = Standing & { onWhole: () => void; flat: boolean; onFlat: ((flat: boolean) => void) | null; onPicture: (() => void) | null };
export function LookBar({ angle, onAngle, onWhole, flat, onFlat, onPicture }: LookProps) {
  const canEdit = useCanEdit();
  /** Before there is anything to move or to plug in, the first thing to put in has the room of the buttons for that. */
  const starting = useSite((x) => !x.site.devices.length) && canEdit;
  const lights = useSite((x) => x.lights);
  const setLights = useSite((x) => x.setLights);
  const setMode = useSite((x) => x.setMode);
  const narrow = useNarrow();
  // What goes first when there isn't room: the word by the switch, adding equipment, the words on two buttons, one of those buttons, some air,
  // the other button. At the start it is where to stand that goes, because there is nothing to see at the back either.
  const [row, less] = useFit(6, narrow ? 4 : 0, `${canEdit} ${flat} ${starting}`);
  const inMenu = less >= 4;
  const add = () => openEditor({ type: 'device-new' });
  return (
    <div ref={row} className={s.bar} role="toolbar" aria-label="The view" data-close={less >= 5 || undefined}>
      <div className={s.lights}><LightSwitch on={lights} onChange={setLights} tip={lights ? 'Lights off: see what is live' : 'Lights on: see the gear'} />{less < 1 && <span className={s.lightsWord} aria-hidden="true">{lights ? 'Lights on' : 'Lights off'}</span>}</div>
      {!(starting && inMenu) && <Stand angle={angle} onAngle={onAngle} options={flat ? FRONT_BACK : [{ value: 'home', label: 'Corner' }, ...FRONT_BACK]} />}
      {!flat && !inMenu && <IconButton icon={<Maximize size={17} />} label="See the whole rack" keys="0" onClick={onWhole} />}
      {canEdit && !inMenu && (!flat || starting || less < 2) && <span className={s.gap} />}
      {canEdit && !flat && !starting && less < 6 && <Tool brief={less >= 3} icon={<Pencil size={16} />} name="Edit" keys="E" onClick={() => setMode('edit')} />}
      {canEdit && !flat && !starting && !inMenu && <Tool brief={less >= 3} icon={<Cable size={16} />} name="Connect" keys="C" onClick={() => setMode('connect')} />}
      {canEdit && (starting || less < 2) && <Button look={starting ? 'main' : 'plain'} icon={<PackagePlus size={16} />} onClick={add}>Add equipment</Button>}
      {(canEdit || onFlat || onPicture || (!flat && inMenu)) && <Menu label="More" button={<IconButton icon={<Ellipsis size={18} />} label="More" />}>
        {!flat && inMenu && <MenuItem icon={<Maximize size={16} />} onSelect={onWhole}>See the whole rack</MenuItem>}
        {onFlat && <MenuItem icon={<LayoutPanelTop size={16} />} checked={flat} onSelect={() => onFlat(!flat)}>Flat drawing</MenuItem>}
        {onPicture && <MenuItem icon={<FileImage size={16} />} onSelect={onPicture}>Save a picture</MenuItem>}
        {canEdit && !flat && !starting && less >= 6 && <MenuItem icon={<Pencil size={16} />} onSelect={() => setMode('edit')}>Edit the rack</MenuItem>}
        {canEdit && !flat && !starting && inMenu && <MenuItem icon={<Cable size={16} />} onSelect={() => setMode('connect')}>Connect two ports</MenuItem>}
        {canEdit && !starting && less >= 2 && <MenuItem icon={<PackagePlus size={16} />} onSelect={add}>Add equipment</MenuItem>}
        {canEdit && <MenuItem icon={<RackIcon size={16} />} onSelect={() => openEditor({ type: 'rack-new' })}>Add a rack</MenuItem>}
      </Menu>}
    </div>
  );
}

function Undoing() {
  const undos = useSite((x) => x.undos.length);
  const redos = useSite((x) => x.redos.length);
  const undo = useSite((x) => x.undo);
  const redo = useSite((x) => x.redo);
  return <><IconButton icon={<Undo2 size={17} />} label="Undo" disabled={!undos} onClick={() => void undo()} /><IconButton icon={<Redo2 size={17} />} label="Do it again" disabled={!redos} onClick={() => void redo()} /></>;
}

/** `children` gets told how much it has to go without. Twelve colours give way before the space between things does, and that before a name. */
const DoingBar = ({ doing, label, words, bad, least, children }: { doing: 'edit' | 'connect'; label: string; words: string; bad?: boolean; least?: number; children: (less: number) => ReactNode }) => {
  const setMode = useSite((x) => x.setMode);
  const [row, less] = useFit(2, least);
  return (
    <div ref={row} className={s.bar} role="toolbar" aria-label={label} data-doing={doing} data-close={less >= (doing === 'edit' ? 1 : 2) || undefined}>
      <p className={s.words} data-own-row data-bad={bad || undefined} role="status">{words}</p>
      {children(less)}
      <Undoing />
      <Button look="main" onClick={() => setMode('look')}>Done</Button>
    </div>
  );
};

export const EditBar = ({ words, bad }: { words: string; bad: boolean }) => (
  <DoingBar doing="edit" label="Editing the rack" words={words} bad={bad}>
    {(less) => <Tool brief={less >= 2} look="line" icon={<PackagePlus size={16} />} name="Add equipment" onClick={() => openEditor({ type: 'device-new' })} />}
  </DoingBar>
);

/** The colours a lead can go in as. The first leaves it open, which is how it starts, so no colour is ever written down that nobody picked. */
const PIECES: { name: string; hex: string | null }[] = [{ name: jacketName(null), hex: null }, ...JACKETS];
const Piece = ({ hex }: { hex: string | null }) => <span className={s.jacket} data-unsaid={hex === null || undefined} style={{ background: hex ?? undefined }} />;

export function ConnectBar({ from, pulled, color, setColor, angle, onAngle }: ReturnType<typeof useJoin> & Standing) {
  const site = useSite((x) => x.site);
  const narrow = useNarrow();
  return (
    <DoingBar doing="connect" label="Connecting ports" {...joinWords(site, from, pulled)} least={narrow ? 1 : 0}>
      {(less) => <>{less >= 1
        ? <Menu label="Colour of the lead" button={<IconButton icon={<Piece hex={color} />} label={`Colour of the lead: ${jacketName(color)}`} />}>
          {PIECES.map((j) => <MenuItem key={j.hex} icon={<Piece hex={j.hex} />} checked={j.hex === color} onSelect={() => setColor(j.hex)}>{j.name}</MenuItem>)}
        </Menu>
        : <div role="radiogroup" aria-label="Colour of the lead" className={s.colours}>
          {PIECES.map((j) => <label key={j.hex} title={j.name}><input type="radio" name="lead-colour" checked={j.hex === color} onChange={() => setColor(j.hex)} aria-label={j.name} /><Piece hex={j.hex} /></label>)}
        </div>}
      <Stand angle={angle} onAngle={onAngle} options={FRONT_BACK} /></>}
    </DoingBar>
  );
}
