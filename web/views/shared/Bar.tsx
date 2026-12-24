// The strip along the top: whose network this is, that nothing here can be changed, and the light switch.
import { Eye } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSite } from '../../app/site.tsx';
import { LightSwitch, Mark } from '../../ui/index.ts';
import s from './shared.module.css';

/** The name is the title of the page, unless what is under it has one of its own (`titled`). */
export function Bar({ name, note, end, titled = false }: { name: string; note?: ReactNode; end?: ReactNode; titled?: boolean }) {
  const Name = titled ? 'p' : 'h1';
  return (
    <header className={s.bar}>
      <span className={s.mark}><Mark size={26} /></span>
      <div className={s.whose}><Name className={`${s.name} clip`}>{name}</Name>{note}</div>
      {end && <div className={s.end}>{end}</div>}
    </header>
  );
}

export const ViewOnly = () => <p className={s.viewOnly}><Eye size={14} aria-hidden="true" />View only</p>;

export function Lights() {
  const lights = useSite((x) => x.lights);
  const setLights = useSite((x) => x.setLights);
  return <><span className={s.lightsWord} aria-hidden="true">{lights ? 'Lights on' : 'Lights off'}</span><LightSwitch on={lights} onChange={setLights} tip={lights ? 'Lights off: see what is live' : 'Lights on: see the gear'} /></>;
}
