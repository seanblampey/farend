// The wall beside the comms cupboard door: a light switch that works, and a jack whose lead goes in when the form does.
import { chooseTheme, useTheme } from '../../app/theme.ts';
import { LightSwitch, PortLight, Tape } from '../../ui/index.ts';
import s from './wall.module.css';

/** Where the lead is: hanging, in and waiting for an answer, in and linked, or in and refused. */
export type Plug = 'out' | 'trying' | 'in' | 'refused';
const LIGHT = { out: 'off', trying: 'slow', in: 'good', refused: 'bad' } as const;

// The same lead and plug as the front page, drawn around the point where they meet.
const LEAD = 'M0 4C0-150-146-150-146-330V-2400';

export function Wall({ plug, tape }: { plug: Plug; tape: string }) {
  const theme = useTheme();
  return (
    <div className={s.wall}>
      <div className={s.plate} data-plug={plug} aria-hidden="true">
        <span className={s.hole} />
        <PortLight state={LIGHT[plug]} />
        <span className={s.tape}><Tape>{tape || ' '}</Tape></span>
        <svg className={s.lead} width="1" height="1">
          <g className={s.moves}>
            <path d={LEAD} className={s.edge} />
            <path d={LEAD} className={s.jacket} />
            <g transform="scale(1.360)">
              <path d="M-6.500 -2h13v11h-13z" className={s.boot} />
              <path d="M-11 8h22v24a2 2 0 0 1-2 2h-18a2 2 0 0 1-2-2z" className={s.plug} />
              <path d="M-4.500 6h9V24h-9z" className={s.clip} />
              {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${-7.7 + i * 2.2} 26.500v6`} className={s.contact} />)}
            </g>
          </g>
        </svg>
      </div>
      <LightSwitch on={theme === 'light'} onChange={(on) => chooseTheme(on ? 'light' : 'dark')} />
    </div>
  );
}
