// Choosing a jack on one device: on its drawn face, or from a list that says the same things.
import { useCallback, useEffectEvent, useLayoutEffect, useMemo, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { portLight } from '../../../../shared/light.ts';
import { isPanel, templateOf, whereIs, type Side } from '../../../../shared/lookup.ts';
import { portEnd } from '../../../../shared/make.ts';
import type { CableEnd, Device, Site, SiteLive } from '../../../../shared/schema.ts';
import { isPowerPort } from '../../../../shared/words.ts';
import { DeviceFace, boxesOf } from '../../../draw/Face.tsx';
import { Button, DeviceIcon, Tape } from '../../../ui/index.ts';
import { aboutJack, hasPoe } from './about-jack.ts';
import { isOpen, jacksOf, nextJack, roomWords, sortOut, type Jack } from './ends.ts';
import s from './chooser.module.css';
import { JackList } from './JackList.tsx';
import { SidePick } from './SidePick.tsx';
import { useArrive } from './useArrive.ts';

type Props = {
  site: Site; live: SiteLive; device: Device;
  side: Side; onSide: (side: Side) => void;
  other: CableEnd | null; mine: string;
  /** Start from the next free jack after this one. */
  after: string;
  /** The jack someone asked for by name that can't be used, so the reason is on show. */
  asked: string;
  onChoose: (e: CableEnd) => void;
  onBack: () => void;
};

export function JackPicker({ site, live, device: d, side, onSide, other, mine, after, asked, onChoose, onBack }: Props) {
  const panel = isPanel(d);
  const t = templateOf(site, d);
  const box = useArrive<HTMLDivElement>(true);
  const [over, setOver] = useState(asked);
  const [near, setNear] = useState('');
  const jacks = useMemo(() => jacksOf(site, d, side, other, mine), [site, d, side, other, mine]);
  const byId = useMemo(() => new Map(jacks.map((j) => [j.id, j])), [jacks]);
  // PoE beside every port in the list helps only where some have it and some don't.
  const sayPoe = useMemo(() => new Set(jacks.filter((j) => j.kind === 'rj45').map((j) => hasPoe(site, d, j))).size > 1, [jacks, site, d]);
  const room = useMemo(() => sortOut(site, live, d, jacks), [site, live, d, jacks]);
  const about = useCallback((j: Jack) => aboutJack(site, live, d, side, j, { sayPoe, shared: room.shared.includes(j) }), [site, live, d, side, sayPoe, room]);
  const drawn = useCallback((id: string) => {
    const cable = byId.get(id)?.cable;
    const power = isPowerPort(byId.get(id)?.kind ?? 'rj45');
    return { plug: cable?.color ?? null, light: panel || power ? null : portLight(site, live, d.id, id).light, state: id === near ? 'followed' as const : id === asked ? 'selected' as const : null };
  }, [byId, site, live, d.id, panel, asked, near]);
  const choose = useCallback((id: string) => { const j = byId.get(id); if (j && isOpen(j)) onChoose(portEnd(d.id, id, side)); else setOver(id); }, [byId, d.id, side, onChoose]);

  const faces = (panel ? [side === 'front' ? 'front' as const : 'rear' as const] : (['front', 'rear'] as const).filter((f) => boxesOf(t, f).some((b) => !byId.get(b.id)?.misfit)));
  const fits = jacks.filter((j) => !j.misfit);
  const open = jacks.filter(isOpen);
  const now = byId.get(over);
  const next = nextJack(fits, after, room) ?? '';

  // A picture wider than the window opens on the jack someone most likely wants, and moves along as they go down the list.
  const show = (id: string) => {
    const jack = box.current?.querySelector(`[data-port="${CSS.escape(id)}"]`);
    const strip = jack?.closest(`.${s.strip}`);
    if (!jack || !strip) return;
    const [j, b] = [jack.getBoundingClientRect(), strip.getBoundingClientRect()];
    if (j.left < b.left || j.right > b.right) strip.scrollLeft += (j.left + j.right - b.left - b.right) / 2;
  };
  const showFirst = useEffectEvent(() => show(asked || next));
  useLayoutEffect(() => showFirst(), [side]);

  const look = (e: PointerEvent) => { if (e.pointerType === 'mouse') setOver((e.target as Element).getAttribute('data-port') ?? ''); };

  const left = roomWords(site, d, room);
  let hint: ReactNode = left ? `${left}. Pick one in the picture or the list.` : 'Nothing here is free just now. The list says why.';
  if (!fits.length) hint = `Nothing on ${d.name} fits this lead. ${jacks[0]?.misfit ?? ''}`;
  else if (!open.length) hint = `Every ${fits.length === 1 ? 'port' : 'one of these'} already has a cable in it. Unplug one first, or choose another device.`;
  if (now) { const { is, full } = about(now); hint = <><span className={s.hintName}><Tape>{now.name}</Tape></span> <strong>{is}.</strong>{full && ` ${full.replace(/[.!?]?$/, (end) => end || '.')}`}</>; }

  const face = (f: 'front' | 'rear') => {
    const boxes = boxesOf(t, f);
    // Big enough to hit: 22px a jack with a mouse, 42px with a thumb. The strip scrolls sideways when that is wider than the window.
    const small = Math.min(...boxes.map((b) => b.w)) + 0.9;
    const size: Record<string, string | number> = { '--mm': t.width, '--high': t.height };
    if (boxes.length > 2) { size['--least'] = `${Math.round((t.width * 22) / small)}px`; size['--least-touch'] = `${Math.round((t.width * 42) / small)}px`; }
    return (
      <figure key={f} className={s.face} data-taken={(now && !isOpen(now)) || undefined} onPointerOver={look} onPointerLeave={() => setOver('')}>
        {!panel && boxesOf(t, 'rear').length > 0 && <figcaption>{f === 'front' ? 'The front of it' : 'The back of it'}</figcaption>}
        <div className={s.strip} style={size as CSSProperties}>
          <DeviceFace className={s.drawing} template={t} side={f} jack={drawn} onPort={choose} label={`${d.name}, ${f === 'front' ? 'from the front' : 'from behind'}. The list below has the same ports.`} />
        </div>
      </figure>
    );
  };

  return (
    <div ref={box} className={s.jacks}>
      <div className={s.device} tabIndex={-1} data-arrive-touch>
        <DeviceIcon kind={d.kind} size={20} />
        <span className={s.deviceWords}><strong>{d.name}</strong><span>{whereIs(site, d)}</span></span>
        <Button size="small" onClick={onBack} data-arrive={!open.length || undefined}>Choose another</Button>
      </div>
      {panel && <SidePick value={side} onChange={onSide} />}
      {faces.map(face)}
      <p className={s.hint} role="status">{hint}</p>
      {fits.length > 0 && <JackList key={side} jacks={fits} room={room} about={about} start={next} onChoose={choose} onNear={(id) => { setNear(id); if (id) show(id); }} />}
    </div>
  );
}
