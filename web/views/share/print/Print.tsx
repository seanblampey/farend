// Sheets of paper: shown on screen at their real proportions, then printed as exactly those sheets and nothing else on the page.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { count } from '../../../../shared/words.ts';
import { Button, openPrint } from '../../../ui/index.ts';
import { Note } from '../Bench.tsx';
import { PAPER, paperWords, type Size } from './paper.ts';
import s from './print.module.css';

export type Job = {
  /** The browser offers this as the file name when someone saves a PDF. */
  name: string;
  size: Size;
  /** One for each sheet. They are functions so a long job is only drawn in full when it is printed. */
  sheets: (() => ReactNode)[];
};

const PX_PER_MM = 96 / 25.4;

// A style sheet made in code is the one way to choose the paper size that Farend's own security rules allow.
const pageSize = (() => { try { return new CSSStyleSheet(); } catch { return null; } })();
const askFor = ({ width, height }: Size): void => pageSize?.replaceSync(`@page { size: ${width}mm ${height}mm; margin: 0; }`);
/** Safari before 18.2 takes no notice of the paper a page asks for. It drops those words as it reads them, which is how to tell. */
const choosesPaper = (() => { askFor(PAPER.a4); return /size/.test(pageSize?.cssRules[0]?.cssText ?? ''); })();
function choosePaper(size: Size): void {
  askFor(size);
  if (pageSize && !document.adoptedStyleSheets.includes(pageSize)) document.adoptedStyleSheets.push(pageSize);
}
function forgetPaper(): void {
  if (pageSize) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== pageSize);
}

/**
 * Prints `job`, from a button or from the browser's own Print. `print(other)` prints something else once, such as a test page.
 * `after` runs when the print window closes on `job`. Browsers don't say whether anything came out, so it has to ask.
 * `printout` has to be rendered somewhere; it can't be seen until it is on paper.
 */
export function usePrinter(job: Job | null, after?: () => void): { print: (other?: Job) => void; printout: ReactNode } {
  const [printing, setPrinting] = useState<Job | null>(null);
  const latest = useRef({ job, after });
  latest.current = { job, after };
  const asked = useRef<Job | null>(null);
  const title = useRef('');

  useEffect(() => {
    const before = () => {
      const next = asked.current ?? latest.current.job;
      if (!next) return;
      asked.current = next;
      choosePaper(next.size);
      title.current = document.title;
      document.title = next.name;
      flushSync(() => setPrinting(next));
    };
    const closed = () => {
      const done = asked.current;
      asked.current = null;
      if (!done) return;
      document.title = title.current;
      if (done === latest.current.job) latest.current.after?.();
    };
    addEventListener('beforeprint', before);
    addEventListener('afterprint', closed);
    return () => { removeEventListener('beforeprint', before); removeEventListener('afterprint', closed); forgetPaper(); };
  }, []);

  // Phones carry on preparing the print after saying it is finished, so the sheets stay until something changes.
  useEffect(() => { if (!asked.current) { setPrinting(null); forgetPaper(); } }, [job]);

  const print = useCallback((other?: Job) => { asked.current = other ?? latest.current.job; openPrint(); }, []);
  // WebKit counts a page in whole pixels, so a sheet even half a pixel taller runs over and puts a blank page after itself. Every sheet loses
  // its last pixel here, which means that nothing on it may take its size from how tall the sheet is.
  const printout = printing && createPortal(
    <div className={s.printout}>{printing.sheets.map((draw, i) => <div key={i} className={s.paper} style={{ width: `${printing.size.width}mm`, height: `calc(${printing.size.height}mm - 1px)` }}>{draw()}</div>)}</div>,
    document.body,
  );
  return { print, printout };
}

type PapersProps = {
  job: Job;
  /** Read aloud for each sheet, e.g. 'Cable labels, sheet 1 of 4'. */
  label: (i: number) => string;
  /** The tallest a sheet may be on screen, so a short one can be seen whole. */
  tallest?: number;
  /** How many to draw before asking. */
  most?: number;
  /** What one of them is called. */
  piece?: string;
  /** The sheets are words and tables that a screen reader can go through, rather than a picture. */
  readable?: boolean;
  /** Something to put over a sheet on screen only. Gets how many screen pixels a millimetre is. */
  over?: (i: number, scale: number) => ReactNode;
};
/** The sheets as they will come out, no bigger than life. */
export function Papers({ job, label, tallest = Infinity, most = 3, piece = 'sheet', readable, over }: PapersProps) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [all, setAll] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setRoom(el.clientWidth);
    const seen = new ResizeObserver(() => setRoom(el.clientWidth));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const [width, height] = [job.size.width * PX_PER_MM, job.size.height * PX_PER_MM];
  // Close to life size, but never blown up: a sheet may only grow the little it takes to fill its column.
  const fill = room / width;
  const scale = Math.min(fill <= 1.2 ? fill : 1, tallest / height);
  const shown = all ? job.sheets : job.sheets.slice(0, most);
  const rest = job.sheets.length - shown.length;
  return (
    <div ref={box} className={s.papers} data-measured={room > 0 || undefined}>
      {!choosesPaper && <div className={s.pick}><Note tone="look"><p>This browser can’t set the paper for you. In its print window, choose {paperWords(job.size)}, and no margins if it asks.</p></Note></div>}
      {room > 0 && shown.map((draw, i) => (
        <figure key={i} className={s.sheet} style={{ width: width * scale, height: height * scale }}>
          <div className={s.paper} role={readable ? 'group' : 'img'} aria-label={label(i)} style={{ width: `${job.size.width}mm`, height: `${job.size.height}mm`, transform: `scale(${scale})` }}>{draw()}</div>
          {over?.(i, scale * PX_PER_MM)}
        </figure>
      ))}
      {rest > 0 && <p className={s.rest}>{count(rest, `more ${piece}`)} like {shown.length === 1 ? 'this' : 'these'}<Button size="small" onClick={() => setAll(true)}>Show {rest === 1 ? 'it' : 'them all'}</Button></p>}
    </div>
  );
}
