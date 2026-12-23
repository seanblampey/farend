// The two ways in, shown until there is a login: real gear, standing on one shelf.
import { LIBRARY } from '../../../../shared/library/index.ts';
import type { Template } from '../../../../shared/schema.ts';
import { JACKETS } from '../../../../shared/words.ts';
import { DeviceFace, type Jack } from '../../../draw/Face.tsx';
import { Button } from '../../../ui/index.ts';
import s from './ask.module.css';

/** Only a picture, so if it ever leaves the library the page carries on without it. */
const face = (id: string): Template | undefined => LIBRARY.find((t) => t.id === id);
const GATEWAY = face('ubnt-ucg-ultra');
const SWITCH = face('gen-switch-24-poe');
const EMPTY: Jack = { plug: null, light: null };
/** A few leads, so it looks like something in use. */
const leads = (list: Partial<Record<(typeof JACKETS)[number]['name'], string>>): ((id: string) => Jack) => {
  const jacks = new Map(Object.entries(list).flatMap(([name, ports]) => ports.split(' ').map((id): [string, Jack] => [id, { plug: JACKETS.find((j) => j.name === name)!.hex, light: 'good' }])));
  return (id) => jacks.get(id) ?? EMPTY;
};
const GATEWAY_LEADS = leads({ Grey: 'wan-1', Blue: 'lan-1 lan-2' });
const SWITCH_LEADS = leads({ Blue: 'lan-1 lan-2 lan-3 lan-4 lan-6 lan-9 lan-11 lan-12', Grey: 'lan-5 lan-8 lan-13 lan-14', White: 'lan-17 lan-18' });

export function Choices({ onChoose }: { onChoose: (which: 'unifi' | 'snmp') => void }) {
  return (
    <>
      <div className={s.shelf} aria-hidden="true">
        {GATEWAY && <DeviceFace template={GATEWAY} side="rear" label="" className={s.gateway} jack={GATEWAY_LEADS} />}
        {SWITCH && <DeviceFace template={SWITCH} label="" className={s.switch} jack={SWITCH_LEADS} />}
      </div>
      <div className={s.choices}>
        <div className={s.choice}>
          <h3>UniFi</h3>
          <p>One key from the console covers every switch and access point it looks after.</p>
          <Button onClick={() => onChoose('unifi')}>Add a UniFi console</Button>
        </div>
        <div className={s.choice}>
          <h3>Any other switch</h3>
          <p>Managed switches from nearly every maker answer over SNMP, once it’s turned on.</p>
          <Button onClick={() => onChoose('snmp')}>Add an SNMP login</Button>
        </div>
      </div>
    </>
  );
}
