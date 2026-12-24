import { batteryWords, lose, staysWords, type Loss } from '../../../shared/power.ts';
import { useSite } from '../../app/site.tsx';
import { Section } from './parts.tsx';
import { StopsList } from './StopsList.tsx';

/** What goes wrong without it, each under its own heading: power first, then the internet. `start` is 'If this stops,' or 'Pull it out and'. */
export function Losses({ start, loss: { off, onBattery, later, cut, stays }, thing = 'thing' }: { start: string; loss: Loss; thing?: string }) {
  const site = useSite((x) => x.site);
  return (
    <>
      {onBattery.length > 0 && (
        <Section title={`${start} ${batteryWords(site, onBattery)}`}>
          {later.length > 0 && <><p>Once {onBattery.length === 1 ? 'that is' : 'they are'} flat, {lose(later.length, 'power')}.</p><StopsList ids={later} /></>}
        </Section>
      )}
      {off.length > 0 && <Section title={`${start} ${lose(off.length, 'power', thing)}`}><StopsList ids={off} /></Section>}
      {cut.length > 0 && <Section title={off.length ? `${cut.length === 1 ? 'One more loses' : `${cut.length} more lose`} the internet` : `${start} ${lose(cut.length, 'the internet', thing)}`}><StopsList ids={cut} /></Section>}
      {stays && <Section title="If you pull it out"><p>{staysWords(site, stays)}</p></Section>}
    </>
  );
}
