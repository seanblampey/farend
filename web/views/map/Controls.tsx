// The controls under the map: lights, which way to see it, moving about, and what stops if something stops.
import { Ellipsis, List, Maximize, Minus, Plus, Printer, Search, Unplug } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useSite } from '../../app/site.tsx';
import { useWide } from '../../app/wide.ts';
import { Button, IconButton, LightSwitch, Menu, MenuItem, Segments } from '../../ui/index.ts';
import s from './map.module.css';

export type By = 'cable' | 'room';
const plenty = matchMedia('(min-width: 1180px)');
const watch = (w: () => void) => { plenty.addEventListener('change', w); return () => plenty.removeEventListener('change', w); };
/** Is there room for every button in one row, even with the side panel open? */
const useRoomy = (): boolean => useSyncExternalStore(watch, () => plenty.matches);

type ControlsProps = {
  by: By;
  onBy: (by: By) => void;
  onZoom: (times: number) => void;
  onWhole: () => void;
  asking: boolean;
  onAsk: (on: boolean) => void;
  onFind: () => void;
  listed: boolean;
  onList: (on: boolean) => void;
  onPrint: () => void;
};
export function Controls({ by, onBy, onZoom, onWhole, asking, onAsk, onFind, listed, onList, onPrint }: ControlsProps) {
  const lights = useSite((x) => x.lights);
  const setLights = useSite((x) => x.setLights);
  const wide = useWide();
  const roomy = useRoomy();
  const drawn = !listed;
  return (
    <div className={s.bar} role="toolbar" aria-label="The map">
      <div className={s.lights}><LightSwitch on={lights} onChange={setLights} tip={lights ? 'Lights off: see the internet run along the cables' : 'Lights on: see the cables in their own colours'} /><span className={s.lightsWord} aria-hidden="true">{lights ? 'Lights on' : 'Lights off'}</span></div>
      <Segments label="Laid out" value={by} onChange={onBy} options={[{ value: 'cable', label: roomy ? 'By cable' : 'Cable' }, { value: 'room', label: roomy ? 'By room' : 'Room' }]} />
      {wide && drawn && (
        <>
          <span className={s.gap} />
          <span className={s.zoom}>
            <IconButton icon={<Minus size={17} />} label="Zoom out" keys="-" onClick={() => onZoom(1 / 1.35)} />
            <IconButton icon={<Plus size={17} />} label="Zoom in" keys="+" onClick={() => onZoom(1.35)} />
          </span>
          <IconButton icon={<Maximize size={16} />} label="See it all" keys="0" onClick={onWhole} />
          <span className={s.gap} />
        </>
      )}
      {wide
        ? <Button look="plain" icon={<Unplug size={16} />} aria-pressed={asking} onClick={() => onAsk(!asking)}>What stops</Button>
        : <IconButton icon={<Unplug size={18} />} label="What stops if this stops" aria-pressed={asking} onClick={() => onAsk(!asking)} />}
      <IconButton icon={<Search size={17} />} label="Find on the map" keys="F" onClick={onFind} />
      {roomy ? (
        <>
          <IconButton icon={<List size={18} />} label={listed ? 'Back to the drawing' : 'Show it as a list'} aria-pressed={listed} onClick={() => onList(!listed)} />
          <IconButton icon={<Printer size={17} />} label="Print the map" onClick={onPrint} />
        </>
      ) : (
        <Menu label="More" align="end" button={<IconButton icon={<Ellipsis size={18} />} label="More" />}>
          {drawn && !wide && <MenuItem icon={<Maximize size={16} />} onSelect={onWhole}>See it all</MenuItem>}
          <MenuItem icon={<List size={16} />} checked={listed} onSelect={() => onList(!listed)}>Show it as a list</MenuItem>
          <MenuItem icon={<Printer size={16} />} onSelect={onPrint}>Print the map</MenuItem>
        </Menu>
      )}
    </div>
  );
}

/** What stops, in a sentence, over the controls. */
export const Answer = ({ children }: { children: ReactNode }) => <p className={s.answer} role="status"><Unplug size={17} aria-hidden="true" /><span>{children}</span></p>;
