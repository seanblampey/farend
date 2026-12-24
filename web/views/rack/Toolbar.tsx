// The controls under the rack: lights, where you stand, and changing things.
import { Cable, Ellipsis, FileImage, LayoutPanelTop, Maximize, PackagePlus, Pencil, Redo2, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { describeEnd } from '../../../shared/lookup.ts';
import { portEnd } from '../../../shared/make.ts';
import { JACKETS } from '../../../shared/words.ts';
import { useCanEdit, useSite } from '../../app/site.tsx';
import { useNarrow } from '../../app/wide.ts';
import { Button, IconButton, LightSwitch, Menu, MenuItem, RackIcon, Segments } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import s from './rack.module.css';
import type { End } from './useJoin.ts';

export type Angle = 'home' | 'front' | 'back';

type LookProps = { /** null while the camera has gone up to something. */ angle: Angle | null; onAngle: (a: Angle) => void; onWhole: () => void; flat: boolean; onFlat: ((flat: boolean) => void) | null; onPicture: (() => void) | null };
export function LookBar({ angle, onAngle, onWhole, flat, onFlat, onPicture }: LookProps) {
  const canEdit = useCanEdit();
  const lights = useSite((x) => x.lights);
  const setLights = useSite((x) => x.setLights);
  const setMode = useSite((x) => x.setMode);
  const narrow = useNarrow();
  return (
    <div className={s.bar} role="toolbar" aria-label="The view">
      <div className={s.lights}><LightSwitch on={lights} onChange={setLights} tip={lights ? 'Lights off: see what is live' : 'Lights on: see the gear'} /><span className={s.lightsWord} aria-hidden="true">{lights ? 'Lights on' : 'Lights off'}</span></div>
      <Segments label="Where you are standing" value={angle} onChange={onAngle} onAgain={angle ? () => onAngle(angle) : undefined} options={flat ? [{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }] : [{ value: 'home', label: 'Corner' }, { value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} />
      {!flat && !narrow && <IconButton icon={<Maximize size={17} />} label="See the whole rack" keys="0" onClick={onWhole} />}
      {canEdit && !flat && !narrow && <span className={s.gap} />}
      {canEdit && !flat && (narrow
        ? <IconButton icon={<Pencil size={17} />} label="Edit" onClick={() => setMode('edit')} />
        : <Button look="plain" icon={<Pencil size={16} />} onClick={() => setMode('edit')}><span className={s.word}>Edit</span></Button>)}
      {canEdit && !flat && !narrow && <Button look="plain" icon={<Cable size={16} />} onClick={() => setMode('connect')}><span className={s.word}>Connect</span></Button>}
      {(canEdit || onFlat || onPicture || (!flat && narrow)) && <Menu label="More" button={<IconButton icon={<Ellipsis size={18} />} label="More" />}>
        {!flat && narrow && <MenuItem icon={<Maximize size={16} />} onSelect={onWhole}>See the whole rack</MenuItem>}
        {onFlat && <MenuItem icon={<LayoutPanelTop size={16} />} checked={flat} onSelect={() => onFlat(!flat)}>Flat drawing</MenuItem>}
        {onPicture && <MenuItem icon={<FileImage size={16} />} onSelect={onPicture}>Save a picture</MenuItem>}
        {canEdit && !flat && narrow && <MenuItem icon={<Cable size={16} />} onSelect={() => setMode('connect')}>Connect two ports</MenuItem>}
        {canEdit && <MenuItem icon={<PackagePlus size={16} />} onSelect={() => openEditor({ type: 'device-new' })}>Add equipment</MenuItem>}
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

const DoingBar = ({ label, words, bad, children }: { label: string; words: string; bad?: boolean; children?: ReactNode }) => {
  const setMode = useSite((x) => x.setMode);
  return (
    <div className={s.bar} role="toolbar" aria-label={label} data-doing>
      <p className={s.words} data-bad={bad || undefined} role="status">{words}</p>
      {children}
      <Undoing />
      <Button look="main" onClick={() => setMode('look')}>Done</Button>
    </div>
  );
};

export const EditBar = ({ words, bad }: { words: string; bad: boolean }) => (
  <DoingBar label="Editing the rack" words={words} bad={bad}><Button icon={<PackagePlus size={16} />} onClick={() => openEditor({ type: 'device-new' })}><span className={s.word}>Add equipment</span></Button></DoingBar>
);

export function ConnectBar({ from, color, onColor }: { from: End | null; color: string; onColor: (hex: string) => void }) {
  const site = useSite((x) => x.site);
  return (
    <DoingBar label="Connecting ports" words={from ? `From ${describeEnd(site, portEnd(from.deviceId, from.portId, from.side))}. Now pick the other end.` : 'Drag from one port to another, or pick both.'}>
      <div role="radiogroup" aria-label="Colour of the lead" className={s.colours}>
        {JACKETS.map((j) => <label key={j.hex} title={j.name}><input type="radio" name="lead-colour" checked={j.hex === color} onChange={() => onColor(j.hex)} aria-label={j.name} /><span style={{ background: j.hex }} /></label>)}
      </div>
    </DoingBar>
  );
}
