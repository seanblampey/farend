// A sheet for the wall beside each rack.
import { useMemo, useState } from 'react';
import type { Rack } from '../../../../shared/schema.ts';
import { count } from '../../../../shared/words.ts';
import { useSession } from '../../../app/session.tsx';
import { useCanEdit, useSite } from '../../../app/site.tsx';
import { siteLink } from '../../../app/where.ts';
import { ButtonLink, Check, Empty, Field, Select } from '../../../ui/index.ts';
import { Bench, PrintButton } from '../Bench.tsx';
import { PAPER, dayOf, onItsSide, type Size } from '../print/paper.ts';
import { fitPages } from '../print/flow.ts';
import { Papers, usePrinter, type Job } from '../print/Print.tsx';
import { usePaperHabits } from '../remember.ts';
import { signUrl } from '../sign/address.ts';
import { gearLists, withoutAddresses, type GearList } from './gear.ts';
import { WIDTHS, planRack } from './plan.ts';
import { RackSheet, blocksOf } from './RackSheet.tsx';

/** Rows are as tall as they can be without needing another page. The last one is about as small as print on a wall can go. */
const ROWS = [5.2, 4.9, 4.6, 4.3, 4, 3.8, 3.6];
const COMFORTABLE = 4.3;

/** The biggest picture of the rack that doesn't cost a page or squeeze the lists. */
function layOut(rack: Rack, gear: GearList[], paper: Size) {
  const tries = WIDTHS.map((widest) => {
    const plan = planRack(rack, paper, widest);
    // Later pages have columns of nearly the same width, so one estimate of the long last lines does for both.
    return { plan, ...fitPages(blocksOf(gear, Math.min(plan.first.width, plan.later.width)), plan.first, plan.later, ROWS) };
  });
  const fewest = Math.min(...tries.map((t) => t.pages.length));
  const best = tries.filter((t) => t.pages.length === fewest);
  const tallest = Math.max(...best.map((t) => t.row));
  return best.find((t) => t.row >= Math.min(COMFORTABLE, tallest)) ?? best[0];
}

export function RacksTab({ first }: { first: string | null }) {
  const recorded = useSite((x) => x.site);
  const share = useSite((x) => x.share);
  const { backend } = useSession();
  const canEdit = useCanEdit();
  const [{ paper, addresses }, setHabits] = usePaperHabits(backend.mode === 'sample');
  const [which, setWhich] = useState(first ?? 'all');
  const site = useMemo(() => (addresses ? recorded : withoutAddresses(recorded)), [recorded, addresses]);
  const racks = useMemo(() => [...site.racks].sort((a, b) => a.order - b.order), [site]);
  const chosen = useMemo(() => { const one = racks.filter((r) => r.id === which); return one.length ? one : racks; }, [racks, which]);

  const pages = useMemo(() => {
    const size = onItsSide(PAPER[paper]);
    const printed = dayOf(new Date());
    return chosen.flatMap((rack: Rack) => {
      const gear = gearLists(site, rack.id);
      const { plan, row, pages } = layOut(rack, gear, size);
      return pages.map((columns, page) => ({ rack, page, of: pages.length, draw: () => <RackSheet site={site} rack={rack} plan={plan} gear={gear} row={row} columns={columns} page={page} pages={pages.length} printed={printed} url={share.on ? signUrl(share.url, rack.id) : ''} /> }));
    });
  }, [site, chosen, paper, share]);
  const job = useMemo<Job | null>(() => (pages.length ? { name: `${chosen.length === 1 ? chosen[0].name : 'Racks'}, ${site.name}`, size: onItsSide(PAPER[paper]), sheets: pages.map((p) => p.draw) } : null), [pages, chosen, site.name, paper]);
  const { print, printout } = usePrinter(job);

  if (!job) {
    return <Empty title="No racks to print yet" actions={canEdit && <ButtonLink look="main" to={siteLink(site.id)}>Add a rack</ButtonLink>}>Once a rack is in the record, its sheet shows what is in it and where every port goes.</Empty>;
  }
  return (
    <Bench
      sum={`${count(chosen.length, 'rack')} on ${count(pages.length, 'sheet')} of ${PAPER[paper].name}`}
      hint="For the wall, or inside the rack door. Colour helps, but black and white works too."
      action={<PrintButton words={`Print ${count(pages.length, 'sheet')}`} run={() => print()} />}
      options={(
        <>
          <Field label="Which rack">
            <Select value={which} onChange={(e) => setWhich(e.target.value)}>
              {racks.length > 1 && <option value="all">Every rack ({racks.length})</option>}
              {racks.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Paper">
            <Select value={paper} onChange={(e) => setHabits({ paper: e.target.value === 'letter' ? 'letter' : 'a4' })}><option value="a4">A4</option><option value="letter">Letter</option></Select>
          </Field>
          <Check label="Show IP addresses" hint="Leave them off if visitors can read the door." checked={addresses} onChange={(e) => setHabits({ addresses: e.target.checked })} />
        </>
      )}>
      <Papers job={job} readable most={6} label={(i) => `${pages[i].rack.name}, page ${pages[i].page + 1} of ${pages[i].of}`} />
      {printout}
    </Bench>
  );
}
