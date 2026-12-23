// What the mouse is over, in a few words, right beside it.
import type { ReactNode, Ref } from 'react';
import { lookup } from '../../../shared/lookup.ts';
import { count, DEVICE_KINDS } from '../../../shared/words.ts';
import { PortLight, Swatch, Tape } from '../../ui/index.ts';
import { cableWords } from '../inspect/RunView.tsx';
import { KindIcon } from './drawing/Things.tsx';
import type { Scene } from './drawing/Drawing.tsx';
import { panelName } from './drawing/panels.ts';
import s from './map.module.css';
import type { Lead, Thing } from './plan/wiring.ts';
import { lightOf, pluggedInto, ROLE_WORDS } from './tell.ts';
import type { Spot } from './spot.ts';

const upper = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const endWords = (scene: Scene, thing: string, port: string): string => { const t = scene.w.things.get(thing) as Thing; return `${t.kind === 'internet' ? `The internet, ${t.name}` : t.name}${port && ` port ${port}`}`; };

export function HoverCard({ scene, spot, card }: { scene: Scene; spot: Spot; card: Ref<HTMLDivElement> }) {
  const inside = spot.type === 'thing' ? thing(scene, spot.id) : spot.type === 'lead' ? lead(scene, spot.id) : panel(scene, spot.id);
  return inside && <div ref={card} className={s.tip} aria-hidden="true">{inside}</div>;
}

function thing(scene: Scene, id: string): ReactNode {
  const { site, live, w } = scene;
  const t = w.things.get(id);
  if (!t) return null;
  const { light, words } = lightOf(site, live, w, t);
  const into = pluggedInto(w, t);
  const what = t.device ? DEVICE_KINDS[t.device.kind].one : t.kind === 'internet' ? 'Where the internet comes in' : 'The other end of a cable';
  return (
    <>
      <strong className={s.tipName}><KindIcon kind={t.kind} size={16} />{t.name}</strong>
      {!t.name.toLowerCase().includes(what.toLowerCase()) && <span className={s.tipLine}>{what}</span>}
      {into.length > 0 && <span className={s.tipLine}>{upper(into.map((x) => (into.length > 1 ? x : `plugged into ${x}`)).join(' and '))}</span>}
      {words && <span className={s.tipLine}><PortLight state={light} />{words}</span>}
      {t.device?.status === 'flagged' && <span className={s.tipLine}><Tape look>{t.device.flag || 'Flagged for a look'}</Tape></span>}
    </>
  );
}

function lead(scene: Scene, id: string): ReactNode {
  const { site, w } = scene;
  const k = w.leads.get(id) as Lead | undefined;
  const c = k && lookup(site).cable.get(k.cables[0]);
  if (!k || !c) return null;
  return (
    <>
      <span className={s.tipLine}><Swatch color={c.color} />{cableWords(c)}{c.label && <Tape look={k.look}>{c.label}</Tape>}</span>
      <strong>{endWords(scene, k.from.thing, k.from.port)}</strong>
      <span>to {endWords(scene, k.to.thing, k.to.port)}</span>
      {k.cables.length > 1 && <span className={s.tipLine}>{count(k.cables.length, 'cable')} in a row, through patch panels</span>}
      {ROLE_WORDS[k.role] && <span className={s.tipLine}>{ROLE_WORDS[k.role]}</span>}
    </>
  );
}

/** A switch and everything under it, from too far out to tell its things apart. */
function panel(scene: Scene, id: string): ReactNode {
  const { plan, w, site, live } = scene;
  const area = plan.areas.find((a) => a.id === id);
  if (!area) return null;
  const things = area.of.filter((x) => x !== id);
  const quiet = area.of.filter((x) => lightOf(site, live, w, w.things.get(x) as Thing).light === 'bad').length;
  const name = panelName(plan, w, id);
  return (
    <>
      {name && <strong>{name}</strong>}
      <span className={s.tipLine}>{count(things.length, 'thing')}. Press to look closer.</span>
      {quiet > 0 && <span className={s.tipLine}><PortLight state="bad" />{quiet === 1 ? 'One has gone quiet' : `${quiet} have gone quiet`}</span>}
    </>
  );
}
