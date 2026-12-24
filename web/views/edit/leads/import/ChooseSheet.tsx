// The first step: a file, or rows copied straight out of a spreadsheet. Shows what a sheet needs for anyone starting from nothing.
import { FileDown, FolderOpen } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { cablesToCsv, devicesToCsv, type About } from '../../../../../shared/csv.ts';
import type { Site } from '../../../../../shared/schema.ts';
import { fileName } from '../../../../../shared/words.ts';
import { Busy, Button, Segments, TextArea, saveFile } from '../../../../ui/index.ts';
import { useArrive } from '../useArrive.ts';
import s from './import.module.css';
import { SheetPicture } from './SheetPicture.tsx';

const EXAMPLES: Record<About, { heads: string[]; rows: string[][]; needs: string }> = {
  cables: {
    heads: ['From device', 'From port', 'To device', 'To port', 'Label', 'Colour'],
    rows: [['Core switch', '17', 'Panel A', '17', 'A-17', 'Yellow'], ['Core switch', '18', 'Panel A', '18', 'A-18', 'Blue'], ['Bar switch', '5', 'Front bar till', '', 'B-05', 'Green']],
    needs: 'Only the two ends have to be there. Type, length, speed, VLAN, status and notes are read too. A name that isn’t in the record yet is added as a new device.',
  },
  devices: {
    heads: ['Name', 'Kind', 'Place', 'IP', 'Model', 'Notes'],
    rows: [['Bar switch', 'Switch', 'Main rack, unit 8', '10.20.0.14', 'USW-24-PoE', ''], ['Front bar till', 'Till', 'Taproom, end of the bar', '10.20.0.131', '', ''], ['Cellar camera', 'Camera', 'Cellar', '', '', 'Needs a ladder']],
    needs: 'Only a name has to be there, or an address to go by. Maker, hardware address (MAC), serial number, asset tag, firmware and status are read too. Something already in the record has its gaps filled in.',
  },
};
const FILES: Record<About, { end: string; from: (site: Site) => string }> = { cables: { end: '-cables', from: cablesToCsv }, devices: { end: '-devices', from: devicesToCsv } };

type Props = {
  site: Site;
  /** Which of the two examples to start with. */
  about: About;
  /** The name of the sheet being read right now, or ''. */
  reading: string;
  /** Something is being held over the window. */
  over: boolean;
  onFiles: (files: File[]) => void;
  onText: (text: string) => void;
  onStop: () => void;
};

export function ChooseSheet({ site, about: start, reading, over, onFiles, onText, onStop }: Props) {
  const box = useArrive<HTMLDivElement>();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [about, setAbout] = useState(start);
  const id = useId();
  const { heads, rows, needs } = EXAMPLES[about];
  const save = (what: Site, end: string) => saveFile(fileName(site.name, `${FILES[about].end}${end}.csv`), FILES[about].from(what), 'text/csv');
  return (
    <div ref={box} className={s.choose}>
      <p className={s.intro} tabIndex={-1} data-arrive-touch>One row for each cable, or one for each device. You see what will happen before anything is saved.</p>
      <div className={s.ways}>
        <section className={s.file} data-over={over || undefined} data-busy={!!reading || undefined}>
          <SheetPicture over={over} />
          <div className={s.fileWords}>
            {/* No list of allowed files: phones are bad at knowing what a CSV is, and a wrong one gets better advice from us. */}
            <input ref={input} type="file" hidden aria-label="A spreadsheet" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; /* so the same file can be chosen again */ }} />
            {reading
              ? <><h3 className={s.reading} role="status"><Busy /><span>Reading {reading}</span></h3><p>Thousands of rows can take a few seconds.</p></>
              : <><h3>{over ? 'Let go to read it' : 'A spreadsheet file'}</h3><p>Excel, LibreOffice or CSV, just as it is.<span className={s.mouse}> Drop it anywhere on this window.</span></p></>}
            <Button look={reading ? 'line' : 'main'} icon={!reading && <FolderOpen size={17} />} onClick={() => (reading ? onStop() : input.current?.click())} data-arrive>{reading ? 'Stop' : 'Choose a file'}</Button>
          </div>
        </section>
        <section className={s.paste}>
          <h3><label htmlFor={id}>Rows you have copied</label></h3>
          <p id={`${id}-how`}>Copy them in Excel or Google Sheets, headings too, and paste them here.</p>
          <TextArea id={id} aria-describedby={`${id}-how`} rows={3} spellCheck={false} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          {typed.trim() && <Button size="small" onClick={() => onText(typed)}>Read these rows</Button>}
        </section>
      </div>
      <section className={s.example}>
        <div className={s.exampleTop}>
          <h3>What a sheet looks like</h3>
          <Segments label="What there is one of on each row" value={about} onChange={setAbout} options={[{ value: 'cables', label: 'Cables' }, { value: 'devices', label: 'Devices' }]} />
        </div>
        <div className={s.sheet} data-about={about}>
          <table>
            <thead><tr><td aria-hidden="true">1</td>{heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{rows.map((row, i) => <tr key={row[0] + row[1]}><td aria-hidden="true">{i + 2}</td>{row.map((cell, k) => <td key={heads[k]}>{cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p>{needs} Your headings can say something else, because you can tell Farend what each column is.</p>
        <div className={s.saves}>
          <Button size="small" icon={<FileDown size={15} />} onClick={() => save({ ...site, [about]: [] }, '-to-fill-in')}>Save an empty one to fill in</Button>
          {site[about].length > 0 && <Button size="small" icon={<FileDown size={15} />} onClick={() => save(site, '')}>Save this site’s own as an example</Button>}
        </div>
      </section>
    </div>
  );
}
