// Says where one end of a cable goes: a jack on a device, a place in words, or the internet.
import { useCallback, useState } from 'react';
import { isPanel, lookup, type Side } from '../../../../shared/lookup.ts';
import { internetEnd, placeEnd } from '../../../../shared/make.ts';
import type { CableEnd, Device, Site, SiteLive } from '../../../../shared/schema.ts';
import { Button, Field, Segments, StepsBack, TextInput } from '../../../ui/index.ts';
import s from './chooser.module.css';
import { DeviceSearch } from './DeviceSearch.tsx';
import { endFor, hasOther, onlyJack, usualSide } from './ends.ts';
import { JackPicker } from './JackPicker.tsx';
import type { Which } from './LeadPicture.tsx';
import { useArrive } from './useArrive.ts';

type Props = {
  site: Site; live: SiteLive; which: Which;
  /** The other end, once it is known. */
  other: CableEnd | null;
  /** Where to start looking: this end as it is now, or the one before it when several go in one after another. */
  start: CableEnd | null;
  /** The cable being moved, or '' for a new one. */
  mine?: string;
  onChoose: (e: CableEnd) => void;
};
type Way = 'device' | 'words' | 'internet';

export function EndChooser({ site, live, which, other, start, mine = '', onChoose }: Props) {
  const [way, setWay] = useState<Way>(start?.type === 'place' ? 'words' : start?.type === 'internet' ? 'internet' : 'device');
  const [open, setOpen] = useState<{ id: string; side: Side; after: string; asked: string; /** From the search, and not where it started. */ isPicked?: boolean } | null>(() => (start?.type === 'port' && hasOther(site, live, start, other, mine) ? { id: start.deviceId, side: start.side, after: start.portId, asked: '' } : null));
  const [text, setText] = useState('');
  const box = useArrive<HTMLElement>();
  const device = open && lookup(site).device.get(open.id);

  const show = useCallback((d: Device, asked = '') => setOpen({ id: d.id, side: isPanel(d) ? usualSide(site, d, other, mine) : 'front', after: '', asked, isPicked: true }), [site, other, mine]);
  const onDevice = useCallback((d: Device) => { const only = onlyJack(site, d, other, mine); if (only) onChoose(only); else show(d); }, [site, other, mine, onChoose, show]);
  const onPort = useCallback((d: Device, portId: string) => { const end = endFor(site, d, portId, other, mine); if (end) onChoose(end); else show(d, portId); }, [site, other, mine, onChoose, show]);
  const onWords = useCallback((text: string) => onChoose(placeEnd(text.slice(0, 120).trim())), [onChoose]);

  return (
    <section ref={box} className={s.chooser} aria-labelledby={`choose-${which}`}>
      <StepsBack count={way === 'device' && device && open?.isPicked ? 1 : 0} onBack={() => setOpen(null)} />
      <div className={s.head}>
        <h3 id={`choose-${which}`} tabIndex={-1} data-arrive-touch>{which === 'a' ? 'Where does the near end go?' : 'Where does the far end go?'}</h3>
        <Segments label="What it goes to" value={way} onChange={setWay} options={[{ value: 'device', label: 'A device' }, { value: 'words', label: 'In words' }, { value: 'internet', label: 'The internet' }]} />
      </div>
      {way === 'device' && (device && open
        ? <JackPicker key={device.id} site={site} live={live} device={device} side={open.side} onSide={(side) => setOpen({ ...open, side, asked: '' })} other={other} mine={mine} after={open.after} asked={open.asked} onChoose={onChoose} onBack={() => setOpen(null)} />
        : <DeviceSearch text={text} onText={setText} site={site} live={live} other={other} mine={mine} onDevice={onDevice} onPort={onPort} onEnd={onChoose} onWords={onWords} />)}
      {way === 'words' && <Say label="Where is it?" hint="For anywhere that isn’t in the record yet, such as a jack on a wall." placeholder="Wall jack behind the bar" first={start?.type === 'place' ? start.text : ''} button="Use these words" onSay={onWords} />}
      {way === 'internet' && <Say label="What is the service called?" hint="Leave it empty if you don’t know." placeholder="Fibre to the premises" first={start?.type === 'internet' && start.text !== 'Internet' ? start.text : ''} button="Use the internet" empty="Internet" onSay={(text) => onChoose(internetEnd(text))} />}
    </section>
  );
}

function Say({ label, hint, placeholder, first, button, empty = '', onSay }: { label: string; hint: string; placeholder: string; first: string; button: string; /** What to use when nothing is typed. */ empty?: string; onSay: (text: string) => void }) {
  const [text, setText] = useState(first);
  const [error, setError] = useState('');
  const send = () => { const said = text.trim() || empty; if (said) onSay(said); else setError('Say where it goes first.'); };
  return (
    <div className={s.say}>
      <Field label={label} hint={hint} error={error}>
        <TextInput autoFocus maxLength={120} placeholder={placeholder} value={text} onChange={(e) => { setText(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } }} />
      </Field>
      <Button look="solid" onClick={send}>{button}</Button>
    </div>
  );
}
