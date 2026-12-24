// Each new cable, drawn between what it joins.
import { Globe, MapPin } from 'lucide-react';
import { count, jacketName } from '../../../../../shared/words.ts';
import { leadStyle } from '../../../../draw/lead.ts';
import { Tape } from '../../../../ui/index.ts';
import { Some } from '../Some.tsx';
import s from './import.module.css';
import type { EndWords, Reading } from './reading.ts';

export function NewLeads({ leads, hasPanels }: { leads: Reading['leads']; /** The sheet has a column for the patch panel in between. */ hasPanels: boolean }) {
  return (
    <section>
      <h3>{count(leads.length, 'new cable')}</h3>
      {hasPanels && <p>A row with a patch panel in the middle is two cables: the lead in front of the panel and the wiring behind it.</p>}
      <Some of={leads} first={6} className={s.leads} what="cables">
        {(c) => (
          <li key={c.id} tabIndex={-1} style={leadStyle(c.color)}>
            <span className="only-read-aloud">{aloud(c.a)} to {aloud(c.b)}{c.color && `, ${jacketName(c.color).toLowerCase()}`}{c.label && `, labelled ${c.label}`}</span>
            <End end={c.a} which="a" />
            <span className={s.lead} aria-hidden="true">{c.label && <Tape>{c.label}</Tape>}</span>
            <End end={c.b} which="b" />
          </li>
        )}
      </Some>
    </section>
  );
}

const aloud = (e: EndWords): string => [e.name, e.port && `port ${e.port}`, e.back && 'at the back'].filter(Boolean).join(' ');

function End({ end: e, which }: { end: EndWords; which: 'a' | 'b' }) {
  return (
    <span className={s.end} data-which={which} aria-hidden="true">
      <span className={s.endName}>{e.name}{e.back && <span className="quiet"> back</span>}</span>
      <span className={s.endPort}>{e.type === 'port' ? <Tape>{e.port}</Tape> : e.type === 'internet' ? <Globe size={17} /> : <MapPin size={17} />}</span>
    </span>
  );
}
