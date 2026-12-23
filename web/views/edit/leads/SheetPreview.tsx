// The second step: what the sheet would do, before anything is saved.
import { Globe, MapPin } from 'lucide-react';
import type { CSSProperties } from 'react';
import { DEVICE_KINDS, count, jacketName } from '../../../../shared/words.ts';
import { Button, DeviceIcon, Tape } from '../../../ui/index.ts';
import { COLUMN_WORDS, unbroken } from './columns.ts';
import s from './import.module.css';
import { willHappen, type EndWords, type Reading } from './reading.ts';
import { Some } from './Some.tsx';
import { useArrive } from './useArrive.ts';

export function SheetPreview({ name, reading: r, onOther }: { name: string; reading: Reading; onOther: () => void }) {
  const box = useArrive<HTMLDivElement>();
  const { main, also } = willHappen(r);
  const used = r.headings.filter((h) => h.as).length;
  return (
    <div ref={box} className={s.preview}>
      <header className={s.top}>
        <div>
          <p className={s.name}>{name}</p>
          <h3 tabIndex={-1} data-arrive data-arrive-touch>{unbroken(main)}</h3>
          {also && <p>{unbroken(also)}</p>}
          {r.stopsAt !== null && <p>That is as much as can go in at once, so it stops at row {(r.stopsAt - 1).toLocaleString('en-AU')}. The rest comes straight after.</p>}
        </div>
        <Button size="small" onClick={onOther}>Use a different one</Button>
      </header>

      {r.problems.length > 0 && (
        <section>
          <h3>{count(r.problems.length, 'row needs a look', 'rows need a look')}</h3>
          <p>{r.ops.length ? 'The rest still goes in. ' : ''}Put {r.problems.length === 1 ? 'it' : 'them'} right in your spreadsheet and bring it in again. What is already in the record is left alone.</p>
          <Some of={r.problems} first={5} className={s.rows} what="rows">
            {(p, i) => <li key={i} tabIndex={-1}><span className={s.gutter}><span className="only-read-aloud">Row </span>{p.row}</span><span><span className={s.why}>{unbroken(p.message)}</span>{p.words && <span className={s.said}>{p.words}</span>}</span></li>}
          </Some>
        </section>
      )}

      <section>
        <h3>{used === r.headings.length ? `All ${count(used, 'column')} understood` : `${used} of ${count(r.headings.length, 'column')} understood`}</h3>
        <ul className={s.columns}>
          {r.headings.map((h, i) => (
            <li key={i} data-off={!h.as || undefined}><span className={s.heading}>{h.heading}</span>{!h.as ? <span className={s.as}>Not used</span> : !same(h.heading, COLUMN_WORDS[h.as]) && <span className={s.as}><span className="only-read-aloud">read as </span>{COLUMN_WORDS[h.as]}</span>}</li>
          ))}
        </ul>
      </section>

      {r.leads.length > 0 && (
        <section>
          <h3>{count(r.leads.length, 'new cable')}</h3>
          {r.headings.some((h) => h.as === 'via.device') && <p>A row with a patch panel in the middle is two cables: the lead in front of the panel and the wiring behind it.</p>}
          <Some of={r.leads} first={6} className={s.leads} what="cables">
            {(c) => (
              <li key={c.id} tabIndex={-1} style={{ '--c': c.color } as CSSProperties}>
                <span className="only-read-aloud">{endAloud(c.a)} to {endAloud(c.b)}, {jacketName(c.color).toLowerCase()}{c.label && `, labelled ${c.label}`}</span>
                <End end={c.a} which="a" />
                <span className={s.lead} aria-hidden="true">{c.label && <Tape>{c.label}</Tape>}</span>
                <End end={c.b} which="b" />
              </li>
            )}
          </Some>
        </section>
      )}

      {r.devices.length > 0 && (
        <section>
          <h3>{count(r.devices.length, 'new device')}</h3>
          <p>Farend guessed what each one is from its name. You can change any of them afterwards.</p>
          <Some of={r.devices} first={6} className={s.devices} what="devices">
            {(d) => <li key={d.id} tabIndex={-1}><DeviceIcon kind={d.kind} size={19} /><span><span className={s.device}>{d.name}</span><span className={s.said}>{DEVICE_KINDS[d.kind].one}, {d.where || 'not placed yet'}</span></span></li>}
          </Some>
        </section>
      )}

      {r.changes.length > 0 && (
        <section>
          <h3>{count(r.changes.length, 'change')} to what is already there</h3>
          <Some of={r.changes} first={5} className={s.changes} what="changes">
            {(c, i) => <li key={i} tabIndex={-1}><span className={s.device}>{c.name}</span><span>{c.what}</span></li>}
          </Some>
        </section>
      )}
    </div>
  );
}

/** 'Length (m)' and 'Length' say the same thing. */
const same = (heading: string, words: string): boolean => heading.replace(/\(.*?\)/g, '').trim().toLowerCase() === words.toLowerCase();
const endAloud = (e: EndWords): string => [e.name, e.port && `port ${e.port}`, e.back && 'at the back'].filter(Boolean).join(' ');

function End({ end: e, which }: { end: EndWords; which: 'a' | 'b' }) {
  return (
    <span className={s.end} data-which={which} aria-hidden="true">
      <span className={s.endName}>{e.name}{e.back && <span className="quiet"> back</span>}</span>
      <span className={s.endPort}>{e.type === 'port' ? <Tape>{e.port}</Tape> : e.type === 'internet' ? <Globe size={17} /> : <MapPin size={17} />}</span>
    </span>
  );
}
