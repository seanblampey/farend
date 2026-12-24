// What is in the record already, above the equipment to choose from, so that nobody adds it a second time.
import { aboutDevice, whereIs } from '../../../../shared/lookup.ts';
import type { Device, Place, Site } from '../../../../shared/schema.ts';
import { Button, DeviceIcon } from '../../../ui/index.ts';
import { MOST_KNOWN, goesHere } from './known.ts';
import s from './known.module.css';

type KnownProps = {
  site: Site;
  title: string;
  found: Device[];
  /** Where something new would go, if that is settled. */
  place?: Place;
  /** Both close the window. Left out while there is something filled in that would be lost. */
  onShow?: (d: Device) => void;
  onPut?: (d: Device) => void;
};

export function Known({ site, title, found, place, onShow, onPut }: KnownProps) {
  const button = (d: Device, words: string, onClick: (d: Device) => void) => <Button size="small" aria-label={`${words}: ${d.name}`} onClick={() => onClick(d)}>{words}</Button>;
  return (
    <section className={s.known} aria-label={title}>
      <h3>{title}</h3>
      <ul>
        {found.slice(0, MOST_KNOWN).map((d) => (
          <li key={d.id}>
            <DeviceIcon kind={d.kind} size={18} />
            <span className={s.words}><span className={s.name}>{d.name}</span><span className={s.detail}>{[aboutDevice(site, d), whereIs(site, d)].filter(Boolean).join(', ')}</span></span>
            {onPut && goesHere(site, d, place) ? button(d, 'Put it here', onPut) : onShow && button(d, 'Show it', onShow)}
          </li>
        ))}
      </ul>
      {found.length > MOST_KNOWN && <p>Type a name to find the other {(found.length - MOST_KNOWN).toLocaleString('en-AU')}.</p>}
    </section>
  );
}
