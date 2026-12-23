// Gear that is in the record without a place, and one press to get it into a rack.
import { useMemo, useState } from 'react';
import { templateOf } from '../../../shared/lookup.ts';
import type { Device, Rack } from '../../../shared/schema.ts';
import { DEVICE_KINDS, count } from '../../../shared/words.ts';
import { useSite, useSiteStore } from '../../app/site.tsx';
import { Button, Check, DeviceIcon, Menu, MenuItem, RackIcon, say } from '../../ui/index.ts';
import { whyNowhere } from '../edit/gear/spots.ts';
import { fillRack } from '../rack/fill.ts';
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
  const chosen = gear.filter((d) => !skip.has(d.id));
  const words = putWords(chosen.length, gear.length);

  const put = async (rack: Rack) => {
    const { ops, left } = fillRack(site, rack.id, chosen);
    const went = chosen.filter((d) => !left.includes(d));
    if (!went.length) { say(whyNowhere(site, rack, templateOf(site, chosen[0]), 'front') || `There is no room in ${rack.name}`, { tone: 'bad' }); return; }
    setBusy(true);
    const done = await store.getState().change(ops, `${went.length === 1 ? went[0].name : count(went.length, 'device')} put in ${rack.name}${left.length ? `. ${left.length} didn’t fit` : ''}`);
    setBusy(false);
    // Straight on to dragging them where they really are, where the picture allows it.
    if (done && zoomTo) store.getState().setMode('edit');
  };
  return (
    <Section title="Not in a rack yet" end={<span className="quiet num">{gear.length}</span>}>
      <p className="quiet">The network can’t say where things stand. Put {gear.length === 1 ? 'it' : 'them'} in a rack here, then drag {gear.length === 1 ? 'it' : 'each one'} to where it really is.</p>
      <ul className={s.waiting}>
        {(showAll ? gear : gear.slice(0, FIRST)).map((d) => (
          <li key={d.id}>
            <Check checked={!skip.has(d.id)} onChange={(e) => setSkip((now) => { const next = new Set(now); if (e.target.checked) next.delete(d.id); else next.add(d.id); return next; })}
              label={<span className={s.waitingOne}><DeviceIcon kind={d.kind} size={18} /><span className={s.rowText}><span className={s.rowTitle}>{d.name}</span><span className={s.rowDetail}>{[templateOf(site, d).maker, templateOf(site, d).model].filter(Boolean).join(' ') || DEVICE_KINDS[d.kind].one}</span></span></span>} />
          </li>
        ))}
      </ul>
      {!showAll && gear.length > FIRST && <Button size="small" look="plain" onClick={() => setShowAll(true)}>Show {gear.length - FIRST} more</Button>}
      <div className={s.buttons}>
        {racks.length === 1
          ? <Button look="main" busy={busy} disabled={!chosen.length} onClick={() => void put(racks[0])}>{words} in {racks[0].name}</Button>
          : (
            <Menu label="Which rack" button={<Button look="main" busy={busy} disabled={!chosen.length}>{words} in a rack</Button>}>
              {racks.map((r) => <MenuItem key={r.id} icon={<RackIcon size={17} />} onSelect={() => void put(r)}>{r.name}</MenuItem>)}
            </Menu>
          )}
      </div>
    </Section>
  );
}
