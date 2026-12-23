// The sheet that goes on the rack door: A5, black on white, so any office printer will do.
import { WIRES } from '../../shared/words.ts';
import s from './sign.module.css';
import { QrCode } from './QrCode.tsx';

export function DoorSign({ site, rack, url, className }: { site: string; /** Leave out for a sign that covers the whole site. */ rack?: string; url: string; className?: string }) {
  return (
    <div className={`${s.sheet} ${className ?? ''}`}>
      <div className={s.name}><span>{rack ?? site}</span>{rack && <small>{site}</small>}</div>
      <QrCode text={url} label={`QR code for ${rack ?? site}`} className={s.code} />
      <p className={s.how}>Point your phone’s camera here to see what every cable in {rack ? 'this rack' : 'this room'} does.</p>
      <p className={s.small}>Looking only. Nothing you tap can change anything.</p>
      <div className={s.wires} aria-hidden="true">{WIRES.map((w) => <i key={w.name} data-striped={w.striped || undefined} style={{ '--wire': w.solid } as React.CSSProperties} />)}</div>
    </div>
  );
}
