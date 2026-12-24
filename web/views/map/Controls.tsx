// The controls under the map: lights, which way to see it, moving about, and what stops if something stops.
import { Ellipsis, List, Maximize, Minus, Plus, Printer, Search, Unplug } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSite } from '../../app/site.tsx';
import { useNarrow } from '../../app/wide.ts';
import { Button, IconButton, LightSwitch, Menu, MenuItem, Segments, useFit } from '../../ui/index.ts';
import s from './map.module.css';

export type By = 'cable' | 'room';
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
  const narrow = useNarrow();
  const drawn = !listed;
  // What goes first when there isn't room: words nobody would miss, two buttons into the menu, zooming (a wheel, two fingers and two taps
  // do that too), the word on the button for what stops, and at last some air.
  const [row, less] = useFit(6, narrow ? 5 : 0, `${listed}`);
  const [roomy, whole] = [less < 3, less < 5];
  return (
    <div ref={row} className={s.bar} role="toolbar" aria-label="The map" data-close={less >= 6 || undefined}>
      <div className={s.lights}><LightSwitch on={lights} onChange={setLights} tip={lights ? 'Lights off: see the internet run along the cables' : 'Lights on: see the cables in their own colours'} />{less < 1 && <span className={s.lightsWord} aria-hidden="true">{lights ? 'Lights on' : 'Lights off'}</span>}</div>
      <Segments label="Laid out" value={by} onChange={onBy} options={[{ value: 'cable', label: less < 2 ? 'By cable' : 'Cable' }, { value: 'room', label: less < 2 ? 'By room' : 'Room' }]} />
      {whole && drawn && (
        <>
          <span className={s.gap} />
          {less < 4 && <IconButton icon={<Minus size={17} />} label="Zoom out" keys="-" onClick={() => onZoom(1 / 1.35)} />}
          {less < 4 && <IconButton icon={<Plus size={17} />} label="Zoom in" keys="+" onClick={() => onZoom(1.35)} />}
          <IconButton icon={<Maximize size={16} />} label="See it all" keys="0" onClick={onWhole} />
          <span className={s.gap} />
        </>
      )}
      {whole
        ? <Button look="plain" icon={<Unplug size={16} />} aria-pressed={asking} onClick={() => onAsk(!asking)}>What stops</Button>
        : <IconButton icon={<Unplug size={18} />} label="What stops if this stops" keys="S" aria-pressed={asking} onClick={() => onAsk(!asking)} />}
      <IconButton icon={<Search size={17} />} label="Find on the map" keys="F" onClick={onFind} />
      {roomy ? (
        <>
          <IconButton icon={<List size={18} />} label={listed ? 'Back to the drawing' : 'Show it as a list'} aria-pressed={listed} onClick={() => onList(!listed)} />
          <IconButton icon={<Printer size={17} />} label="Print the map" onClick={onPrint} />
        </>
      ) : (
        <Menu label="More" align="end" button={<IconButton icon={<Ellipsis size={18} />} label="More" />}>
          {drawn && !whole && <MenuItem icon={<Maximize size={16} />} onSelect={onWhole}>See it all</MenuItem>}
          <MenuItem icon={<List size={16} />} checked={listed} onSelect={() => onList(!listed)}>Show it as a list</MenuItem>
          <MenuItem icon={<Printer size={16} />} onSelect={onPrint}>Print the map</MenuItem>
        </Menu>
      )}
    </div>
  );
}

/** What stops, in a sentence, over the controls. */
export const Answer = ({ children }: { children: ReactNode }) => <p className={s.answer} role="status"><Unplug size={17} aria-hidden="true" /><span>{children}</span></p>;
