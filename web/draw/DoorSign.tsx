// The sheet that goes on the rack door: A5, black on white, so any office printer will do.
import { WIRES } from '../../shared/words.ts';
import s from './sign.module.css';
import { QrCode } from './QrCode.tsx';

/** Long names are set smaller, so they never push the last lines off the sign. */
const long = (name: string): 'yes' | 'very' | undefined => (name.length > 44 ? 'very' : name.length > 22 ? 'yes' : undefined);

type DoorSignProps = { site: string; /** Leave out for a sign that covers the whole site. */ rack?: string; /** Empty until there is a code, which leaves a space for it. */ url: string; className?: string };
export function DoorSign({ site, rack, url, className }: DoorSignProps) {
  return (
    <div className={`${s.sheet} ${className ?? ''}`}>
      <div className={s.name} data-long={long(rack ?? site)}><span>{rack ?? site}</span>{rack && <small>{site}</small>}</div>
      {url ? <QrCode text={url} label={`QR code for ${rack ?? site}`} className={s.code} /> : <div className={`${s.code} ${s.blank}`}><span>Your code goes here</span></div>}
      <p className={s.how}>Point your phone’s camera here to see what every cable in {rack ? 'this rack' : 'this room'} does.</p>
      <p className={s.small}>Looking only. Nothing you tap can change anything.</p>
      <div className={s.wires} aria-hidden="true">{WIRES.map((w) => <i key={w.name} data-striped={w.striped || undefined} style={{ '--wire': w.solid } as React.CSSProperties} />)}</div>
    </div>
  );
}
