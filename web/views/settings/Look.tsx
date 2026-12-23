// Lights on, lights off, or whatever this device does.
import { useId, type ReactNode } from 'react';
import { chooseTheme, useThemeChoice, type ThemeChoice } from '../../app/theme.ts';
import { Section } from './Section.tsx';
import s from './settings.module.css';

const CHOICES: { value: ThemeChoice; name: string; room: ReactNode }[] = [
  { value: 'light', name: 'Light', room: <Room lights /> },
  { value: 'dark', name: 'Dark', room: <Room /> },
  { value: 'device', name: 'Same as this device', room: <><Room lights /><Room half /></> },
];

export function Look() {
  const choice = useThemeChoice();
  const group = useId();
  return (
    <Section title="The look" about={<p>With the lights on you see the gear. With them off you see what is live. Kept on this device only.</p>}>
      <div role="radiogroup" aria-label="The look" className={s.looks}>
        {CHOICES.map((c) => (
          <label key={c.value} className={s.look}>
            <input type="radio" name={group} checked={choice === c.value} onChange={() => chooseTheme(c.value)} />
            <span className={s.room}>{c.room}</span>
            <span>{c.name}</span>
          </label>
        ))}
      </div>
    </Section>
  );
}

const PORTS = [0, 1, 2, 3, 4, 5, 6, 7];
const LEADS = ['#2563c9', '#2e9b57', '#ffc61a', '#2563c9', '#e8711a', '#2e9b57'];
const x = (port: number): number => 77 + port * 10;

/** The same corner of the same cupboard twice: in paint and plastic, or in lights. */
function Room({ lights = false, half = false }: { lights?: boolean; half?: boolean }) {
  const c = lights
    ? { wall: '#e3e8e6', inside: '#d3dad7', frame: '#2b3335', panel: '#2f383b', gear: '#c5cecb', edge: '#2b3335', hole: '#14191b', plate: '#fbfcfb', rim: '#b4bfbb', on: '#ffffff', off: '#c5cfcb' }
    : { wall: '#1c2224', inside: '#171c1e', frame: '#4f5c60', panel: '#262e31', gear: '#262e31', edge: '#4f5c60', hole: '#0f1315', plate: '#3b4548', rim: '#596568', on: '#262d30', off: '#566266' };
  const unit = (top: number, fill: string, lit: string) => (
    <g>
      <rect x="71.500" y={top} width="89" height="14" fill={fill} stroke={c.edge} strokeWidth="0.700" />
      {PORTS.map((p) => (
        <g key={p}>
          <rect x={x(p) - 3} y={top + 5} width="6" height="5.500" fill={c.hole} />
          {!lights && lit[p] !== '.' && <rect x={x(p) - 3} y={top + 2} width="3" height="1.600" fill={lit[p] === 'g' ? '#3ddc7f' : '#ff9a3a'} />}
        </g>
      ))}
    </g>
  );
  return (
    <svg viewBox="0 0 180 112" preserveAspectRatio="xMidYMid slice" aria-hidden="true" data-half={half || undefined}>
      <rect width="180" height="112" fill={c.wall} />
      <rect x="20" y="37" width="22" height="34" rx="2.600" fill={c.plate} stroke={c.rim} strokeWidth="0.800" />
      <rect x="27.500" y="45" width="7" height="9" fill={c.on} />
      <rect x="27.500" y="54" width="7" height="9" fill={c.off} />
      <rect x="66" y="10" width="100" height="110" fill={c.inside} stroke={c.frame} strokeWidth={lights ? 0 : 0.700} />
      {lights && <path d="M66 112V10h100v102h-5V15H71v97z" fill={c.frame} />}
      {unit(22, c.panel, '........')}
      {unit(62, c.gear, 'ggg.gog.')}
      <rect x="84" y="92" width="50" height="13" rx="2" fill={lights ? '#f3f6f5' : c.gear} stroke={c.edge} strokeWidth="0.700" />
      {!lights && <rect x="88" y="97" width="3" height="1.600" fill="#3ddc7f" />}
      {LEADS.map((color, i) => (
        <path key={i} d={`M${x(i)} 30C${x(i)} 54 ${x(i + 1)} 46 ${x(i + 1)} 69`} fill="none" stroke={color} strokeWidth={lights ? 2.600 : 1.300} strokeLinecap="round" />
      ))}
    </svg>
  );
}
