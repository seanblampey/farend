import s from './kit.module.css';
import { Tip } from './Tip.tsx';

/** The switch by the comms cupboard door. On shows what is there; off shows what is live. */
export function LightSwitch({ on, onChange, large, tip }: { on: boolean; onChange: (on: boolean) => void; large?: boolean; tip?: string }) {
  return (
    <Tip text={tip ?? (on ? 'Turn the lights off' : 'Turn the lights on')}>
      <button type="button" role="switch" aria-checked={on} aria-label="Lights" className={s.lightSwitch} data-size={large ? 'large' : undefined} onClick={() => onChange(!on)}>
        <span className={s.plate} aria-hidden="true"><span className={s.rocker}><i /><i /></span></span>
      </button>
    </Tip>
  );
}
