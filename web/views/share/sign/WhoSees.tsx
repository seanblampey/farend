// Exactly what somebody with only the code can and can't see. The server decides (server/trim.ts), and these words follow it.
import { Check } from '../../../ui/index.ts';
import { Group } from '../Bench.tsx';
import s from './sign.module.css';

export function WhoSees({ details, onChange }: { details: boolean; /** Leave out for people who may only look. */ onChange?: (details: boolean) => void }) {
  return (
    <Group title="What people with the code see">
      <ul className={s.list}>
        <li>The racks, and every device in the record: its name, kind and place</li>
        <li>Every cable: its label, colour, length, speed and both ends</li>
        <li>The names given to ports</li>
        <li>What is on the network now, and when it was last seen</li>
        <li>That something is flagged, but not why</li>
        {!onChange && details && <li>Addresses, network names, VLANs and photos, the site’s street address, and devices that aren’t in the record yet</li>}
      </ul>
      {onChange && (
        <Check label="Show addresses and photos too" checked={details} onChange={(e) => onChange(e.target.checked)}
          hint="Also network names, VLANs, the site’s street address, and devices that aren’t in the record yet. Leave it off if anyone could walk up to the rack." />
      )}
      <p className={s.never}>Never shown</p>
      <ul className={s.list} data-never="">
        {!onChange && !details && <li>Addresses, network names, VLANs and photos</li>}
        <li>Notes</li>
        <li>Serial and asset numbers</li>
        <li>Links and keys for signing in to equipment</li>
        <li>Anything hidden on the Network page</li>
        <li>Who changed what</li>
      </ul>
    </Group>
  );
}
