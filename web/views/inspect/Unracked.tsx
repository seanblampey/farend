// Gear that is in the record without a place, and one press to get it into a rack.
import { useMemo, useState } from 'react';
import { aboutDevice } from '../../../shared/lookup.ts';
import type { Device, Rack } from '../../../shared/schema.ts';
import { count } from '../../../shared/words.ts';
import { useSite, useSiteStore } from '../../app/site.tsx';
import { Button, Check, DeviceIcon, Menu, MenuItem, RackIcon, say } from '../../ui/index.ts';
import { openEditor } from '../edit/open.ts';
import { fillRack, goesIn, nowhereToGo, sayFilled } from '../rack/fill.ts';
import { useFrame } from './Card.tsx';
import s from './inspect.module.css';
import { Section } from './parts.tsx';

const FIRST = 8;

/** 'Put it', 'Put both', 'Put all 8', or 'Put 5' when some are left out. */
const putWords = (chosen: number, all: number): string => (chosen < all ? `Put ${chosen}` : all === 1 ? 'Put it' : all === 2 ? 'Put both' : `Put all ${all}`);

export function Unracked({ gear }: { gear: Device[] }) {
  const store = useSiteStore();
  const site = useSite((x) => x.site);
  const { zoomTo } = useFrame();
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const racks = useMemo(() => [...site.racks].sort((a, b) => a.order - b.order), [site.racks]);
  const chosen = useMemo(() => gear.filter((d) => !skip.has(d.id)), [gear, skip]);
  const full = useMemo(() => nowhereToGo(site, chosen), [site, chosen]);
  const words = putWords(chosen.length, gear.length);

  const put = async (rack: Rack) => {
    const going = goesIn(rack, chosen);
    const fill = fillRack(site, rack.id, going);
    if (fill.left.length === going.length) { say(`There is no room left in ${rack.name}. Try another rack`, { tone: 'bad' }); return; }
    setBusy(true);
    const done = await store.getState().change(fill.ops, sayFilled(rack.name, going, fill));
    setBusy(false);
    // Straight on to dragging them where they really are, where the picture allows it.
    if (done && zoomTo) store.getState().setMode('edit');
  };
  return (
    <Section title="Not in a rack yet" end={<span className="quiet num">{gear.length}</span>}>
      <p className="quiet">{gear.length === 1 ? 'This usually stands in a rack. Put it in one here, then drag it to where it really is.' : 'These usually stand in a rack. Put them in one here, then drag each one to where it really is.'}</p>
      <ul className={s.waiting}>
        {(showAll ? gear : gear.slice(0, FIRST)).map((d) => (
          <li key={d.id}>
            <Check checked={!skip.has(d.id)} onChange={(e) => setSkip((now) => { const next = new Set(now); if (e.target.checked) next.delete(d.id); else next.add(d.id); return next; })}
              label={<span className={s.waitingOne}><DeviceIcon kind={d.kind} size={18} /><span className={s.rowText}><span className={s.rowTitle}>{d.name}</span><span className={s.rowDetail}>{aboutDevice(site, d)}</span></span></span>} />
          </li>
        ))}
      </ul>
      {!showAll && gear.length > FIRST && <Button size="small" look="plain" onClick={() => setShowAll(true)}>Show {gear.length - FIRST} more</Button>}
      {full && <p>{racks.length === 1 ? `The record says ${racks[0].name} is ${count(racks[0].units, 'unit')} tall, and there’s no room left in it. If yours is taller, change its size. If not, add the rack ${chosen.length === 1 ? 'this is' : 'these are'} in.` : `There’s no room left in any of the racks. Make one taller if it really is, or add the rack ${chosen.length === 1 ? 'this is' : 'these are'} in.`}</p>}
      <div className={s.buttons}>
        {full
          ? <>{racks.length === 1 && <Button look="main" onClick={() => openEditor({ type: 'rack', id: racks[0].id, size: true })}>Change its size</Button>}<Button look={racks.length === 1 ? 'line' : 'main'} onClick={() => openEditor({ type: 'rack-new' })}>Add a rack</Button></>
          : racks.length === 1
            ? <Button look="main" busy={busy} disabled={!chosen.length} onClick={() => void put(racks[0])}>{words} in {racks[0].name}</Button>
            : (
              <Menu label="Which rack" button={<Button look="main" busy={busy} disabled={!chosen.length}>{words} in a rack</Button>}>
                {racks.map((r) => {
                  const n = goesIn(r, chosen).length;
                  return <MenuItem key={r.id} icon={<RackIcon size={17} />} disabled={!n} end={n < chosen.length && `${n || 'none'} of them`} onSelect={() => void put(r)}>{r.name}</MenuItem>;
                })}
              </Menu>
            )}
      </div>
    </Section>
  );
}
