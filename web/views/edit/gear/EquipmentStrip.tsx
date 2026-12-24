// The chosen equipment, standing on a shelf across the top of the window.
import type { CSSProperties, ReactNode } from 'react';
import type { Template } from '../../../../shared/schema.ts';
import { DeviceFace } from '../../../draw/Face.tsx';
import { sideToShow } from '../../../draw/flat.ts';
import { Button } from '../../../ui/index.ts';
import { aboutBeside, fullName } from './catalogue.ts';
import { seenFrom } from './describe.ts';
import s from './gear.module.css';

/** Room for one piece of 19-inch gear, or as much of something tall as fits. */
const WIDE = 484.6;
const TALL = 84;

type StripProps = {
  template: Template;
  /** In place of its ports and size. */
  about?: ReactNode;
  /** Said under that, until there is something to put right. */
  note?: string | null;
  /** What the button says when there is room to say it. */
  other?: string;
  onChange?: () => void;
  error?: string | null;
};

export function EquipmentStrip({ template: t, about, note, other = 'Choose something else', onChange, error }: StripProps) {
  const [w, h] = [t.width + 2, t.height + 2];
  const k = Math.min(1, WIDE / w, TALL / h);
  const side = sideToShow(t);
  const words = about ?? seenFrom(side, aboutBeside(t));
  return (
    <div className={s.strip}>
      <div className={s.stand} style={{ '--w': w * k, '--h': h * k } as CSSProperties} aria-hidden="true"><DeviceFace template={t} side={side} label="" /></div>
      <div className={s.what}>
        <h3 tabIndex={-1} data-arrive-touch="">{fullName(t)}</h3>
        {words && <p>{words}</p>}
        {error ? <p className={s.stripError} role="alert">{error}</p> : note && <p className={s.stripNote} role="status">{note}</p>}
      </div>
      {onChange && <Button onClick={onChange}><span className={s.roomy}>{other}</span><span className={s.tight}>Change</span></Button>}
    </div>
  );
}
