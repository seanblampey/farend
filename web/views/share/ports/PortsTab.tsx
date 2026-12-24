// A page for each switch and panel, with every port on it.
import { useMemo, useState } from 'react';
import { templateOf } from '../../../../shared/lookup.ts';
import type { Device } from '../../../../shared/schema.ts';
import { DEVICE_KINDS, count } from '../../../../shared/words.ts';
import { useSession } from '../../../app/session.tsx';
import { useCanEdit, useSite } from '../../../app/site.tsx';
import { siteLink } from '../../../app/where.ts';
import { ButtonLink, Check, Empty, Field, Select } from '../../../ui/index.ts';
import { Bench, PrintButton } from '../Bench.tsx';
import { fitPages } from '../print/flow.ts';
import { PAPER, dayOf } from '../print/paper.ts';
import { Papers, usePrinter, type Job } from '../print/Print.tsx';
import { withoutAddresses } from '../racks/gear.ts';
import { usePaperHabits } from '../remember.ts';
import { portList } from './lists.ts';
import { PortSheet, areas } from './PortSheet.tsx';
import { withPorts } from './which.ts';

/** Rows grow to fill the page, which leaves more room to write. The last one gets a 48-port switch on a single sheet of Letter. */
const ROWS = [8.4, 7.8, 7.2, 6.6, 6, 5.6, 5.2, 4.9, 4.6, 4.4, 4.2, 4, 3.8];

export function PortsTab({ first }: { first: string | null }) {
  const recorded = useSite((x) => x.site);
  const { backend } = useSession();
  const canEdit = useCanEdit();
  const [{ paper, addresses }, setHabits] = usePaperHabits(backend.mode === 'sample');
  const [which, setWhich] = useState(first ?? 'all');
  const [free, setFree] = useState(true);
  const site = useMemo(() => (addresses ? recorded : withoutAddresses(recorded)), [recorded, addresses]);
  const { main, other } = useMemo(() => withPorts(site), [site]);
  const usual = main.length ? main : other;
  const chosen = useMemo(() => { const one = [...main, ...other].filter((d) => d.id === which); return one.length ? one : usual; }, [main, other, usual, which]);

  const pages = useMemo(() => {
    const size = PAPER[paper];
    const printed = dayOf(new Date());
    return chosen.flatMap((d: Device) => {
      const list = portList(site, d);
      const rows = free ? list.rows : list.rows.filter((r) => r.front || r.back);
      const { first, later } = areas(templateOf(site, d), size);
      const { row, pages } = fitPages(() => [{ key: d.id, head: 1, rows: rows.length, foot: 0 }], first, later, ROWS);
      return pages.map(([[piece]], page) => ({ d, page, of: pages.length, draw: () => <PortSheet site={site} list={list} rows={rows} paper={size} row={row} piece={piece} page={page} pages={pages.length} printed={printed} /> }));
    });
  }, [site, chosen, paper, free]);
  const job = useMemo<Job | null>(() => (pages.length ? { name: `${chosen.length === 1 ? `${chosen[0].name} ports` : 'Port lists'}, ${site.name}`, size: PAPER[paper], sheets: pages.map((p) => p.draw) } : null), [pages, chosen, site.name, paper]);
  const { print, printout } = usePrinter(job);

  if (!job) {
    return <Empty title="Nothing with ports yet" actions={canEdit && <ButtonLink look="main" to={siteLink(site.id)}>Go to the racks</ButtonLink>}>Once a switch or a patch panel is in the record, every one of its ports can be printed here.</Empty>;
  }
  const kinds = chosen.length === 1 ? DEVICE_KINDS[chosen[0].kind].one.toLowerCase() : null;
  return (
    <Bench
      sum={`${kinds ? `1 ${kinds}` : `${count(chosen.length, 'port list')}`} on ${count(pages.length, 'sheet')} of ${PAPER[paper].name}`}
      hint={`${chosen.length > 1 && pages.length === chosen.length ? 'One page each, with' : 'With'} room to write down what you change.`}
      action={<PrintButton words={`Print ${count(pages.length, 'sheet')}`} run={() => print()} />}
      options={(
        <>
          <Field label="Which equipment">
            <Select value={which} onChange={(e) => setWhich(e.target.value)}>
              {usual.length > 1 && <option value="all">{main.length ? 'Every switch and panel' : 'Everything with ports'} ({usual.length})</option>}
              {main.length > 0 && <optgroup label="Switches and panels">{main.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>}
              {other.length > 0 && <optgroup label="Anything else with ports">{other.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>}
            </Select>
          </Field>
          <Field label="Paper">
            <Select value={paper} onChange={(e) => setHabits({ paper: e.target.value === 'letter' ? 'letter' : 'a4' })}><option value="a4">A4</option><option value="letter">Letter</option></Select>
          </Field>
          <Check label="List free ports too" hint="Leaves a line for each one, ready to fill in." checked={free} onChange={(e) => setFree(e.target.checked)} />
          <Check label="Show IP addresses" hint="Leave them off if visitors can read the page." checked={addresses} onChange={(e) => setHabits({ addresses: e.target.checked })} />
        </>
      )}>
      <Papers job={job} readable most={2} label={(i) => `${pages[i].d.name}, page ${pages[i].page + 1} of ${pages[i].of}`} />
      {printout}
    </Bench>
  );
}
