// The opening: a rack you walk up to by scrolling. First the whole thing, then one lead from port to panel, then the lights go off.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { portLight } from '../../../shared/light.ts';
import { lookup, whereIs } from '../../../shared/lookup.ts';
import type { Site, SiteLive } from '../../../shared/schema.ts';
import { capital } from '../../../shared/words.ts';
import { farEnd } from '../../../shared/trace.ts';
import { useLightsOff, useReducedMotion } from '../../app/theme.ts';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import { RackView, type Padding } from '../../draw/RackView.tsx';
import type { RackScene, View3D } from '../../three/types.ts';
import { LightSwitch, Logo, PortLight, Tape } from '../../ui/index.ts';
import s from './hero.module.css';
import { between, smooth, useOnScroll } from './scroll.ts';

const PORT = { deviceId: 'core', portId: 'lan-17' };
const HOME: View3D = { type: 'home' };
const CLOSE: View3D = { type: 'lead', ...PORT };
/** The words are beside the rack, and not above it as on a phone held upright. The style sheet says the same. */
const sideBySide = matchMedia('(min-width: 861px), (min-width: 640px) and (max-height: 480px)');

/** 0 the whole rack, 1 one lead, 2 lights off, 3 scrolled past. */
type Step = 0 | 1 | 2 | 3;

export function Hero({ site, live, buttons }: { site: Site; live: SiteLive; /** What to do next, main one first. */ buttons: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const opening = useRef<HTMLDivElement>(null);
  const callout = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const scene = useRef<RackScene | null>(null);
  const where = useRef(0);
  const [step, setStep] = useState<Step>(0);
  const [flipped, setFlipped] = useState(false);
  const [padding, setPadding] = useState<Padding>();
  const still = useReducedMotion();
  const off = (step === 2) !== flipped;
  useLightsOff(off);

  const run = useMemo(() => {
    const far = farEnd(site, PORT);
    const l = lookup(site);
    const end = far.deviceId ? l.device.get(far.deviceId) : undefined;
    const meters = far.run.cables.reduce((n, id) => n + (l.cable.get(id)?.meters ?? 0), 0);
    return { ...far, meters, place: end ? whereIs(site, end) : '', light: portLight(site, live, PORT.deviceId, PORT.portId) };
  }, [site, live]);

  /** Draws a thin line from the card to the port it is about. */
  const pointAt = () => {
    const to = scene.current?.locate({ type: 'port', ...PORT, side: 'front' });
    const [card, stage] = [callout.current?.getBoundingClientRect(), track.current?.firstElementChild?.getBoundingClientRect()];
    line.current?.setAttribute('d', to && card && stage ? leaderTo(to, { left: card.left - stage.left, right: card.right - stage.left, top: card.top - stage.top, bottom: card.bottom - stage.top }) : '');
  };
  // The camera eases after the scrolling, so the line follows it picture by picture for as long as it shows.
  useEffect(() => {
    if (step !== 1) return;
    let next = requestAnimationFrame(function follow() { pointAt(); next = requestAnimationFrame(follow); });
    return () => cancelAnimationFrame(next);
  }, [step]);
  const place = (t: number) => {
    const sc = scene.current;
    if (!sc) return;
    if (t < 0.5) sc.setViewBetween(HOME, CLOSE, still ? Number(t > 0.18) : smooth(between(t, 0.06, 0.3)));
    else sc.setViewBetween(CLOSE, HOME, still ? Number(t > 0.58) : smooth(between(t, 0.56, 0.76)));
    sc.setFollowProgress(still ? 1 : between(t, 0.26, 0.42));
  };
  useOnScroll(track, (box, viewport) => {
    const t = between(-box.top, 0, box.height - viewport);
    where.current = t;
    const next: Step = box.bottom < viewport * 0.4 ? 3 : t < 0.18 ? 0 : t < 0.58 ? 1 : 2;
    if (next !== step) { setStep(next); setFlipped(false); }
    // Beside the words, or below them on a phone, so either way it starts where the longest of them ends.
    const words = opening.current;
    const p = sideBySide.matches || !words ? { top: 76, right: innerWidth * 0.05, bottom: 28, left: Math.max(innerWidth * 0.47, words ? words.offsetLeft + words.offsetWidth : 0) }
      : { top: words.offsetTop + words.offsetHeight + 20, right: 14, bottom: 24, left: 14 };
    if (p.left !== padding?.left || p.top !== padding.top) setPadding(p);
    place(t);
  });
  const shows = (n: Step) => ({ className: s.words, 'data-on': step === n || undefined });

  return (
    <div ref={track} className={s.track}>
      <div className={s.stage}>
        <RackView site={site} live={live} lights={!off} padding={padding} options={{ passive: true }} followed={step === 1 ? run.run.cables : null} className={s.scene}
          label="The sample site’s main rack in 3D" onScene={(x) => { scene.current = x; if (x) place(where.current); }}
          flat={<div className={s.flat} style={{ '--below-words': `${padding?.top ?? 0}px` } as CSSProperties}><RackDrawing site={site} live={live} rackId="rack-main" followed={step === 1 ? run.run.cables : null} /></div>} />
        <svg className={s.leader} data-on={step === 1 || undefined} aria-hidden="true"><path ref={line} /></svg>
        <header className={s.top}>
          <Logo />
          <LightSwitch on={!off} onChange={() => setFlipped((f) => !f)} />
        </header>
        <div {...shows(0)} ref={opening}>
          <h1>Follow any cable to its far end</h1>
          <p>Farend draws your network closet in 3D, reads the network it sits on, and shows what is plugged into what.</p>
          <div className={s.buttons}>{buttons}</div>
        </div>
        <div {...shows(1)}>
          <div ref={callout} className={s.callout}>
            <div className={s.port}><Tape>A-17</Tape><span>Core switch, port 17</span></div>
            <h2>{run.title}</h2>
            <p>{capital(run.detail)}. {run.meters} metres of cable, ending at {run.place.replace(/^(\S+), (\S)/, (_, room: string, c: string) => `the ${room.toLowerCase()} ${c.toLowerCase()}`)}.</p>
            <p className={s.light}><PortLight state={run.light.light} />{run.light.words}</p>
          </div>
        </div>
        <div {...shows(2)}>
          <div className={s.switchRow}><LightSwitch large on={!off} onChange={() => setFlipped((f) => !f)} /><h2>{off ? 'Lights off' : 'Lights on'}</h2></div>
          <p>With the lights on you see the gear. Turn them off and you see the network: equipment goes to glass, and light runs down each cable from the internet box to whatever it feeds.</p>
        </div>
      </div>
    </div>
  );
}


/** From the side of the card to a port beside it, or from its lower edge to one below, with one 45 degree bend and a gap before the port. */
function leaderTo(to: { x: number; y: number }, card: { left: number; right: number; top: number; bottom: number }): string {
  const gap = 24;
  if (to.x > card.right + gap * 2) {
    const y = card.top + 40; // level with the name of the port
    return `M${card.right} ${y}H${Math.max(card.right + 12, to.x - gap - Math.abs(to.y - y))}L${to.x - gap} ${to.y}`;
  }
  const x = Math.min(card.right - 20, Math.max(card.left + 20, to.x - 30));
  return `M${x} ${card.bottom}V${Math.max(card.bottom + 10, to.y - gap - Math.abs(to.x - x))}L${to.x} ${to.y - gap}`;
}
