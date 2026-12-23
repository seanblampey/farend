// The map on paper: black on white, with only the leads in colour.
import type { By } from '../Controls.tsx';
import { Cables } from '../drawing/Cables.tsx';
import { linesAt, tapeKey, underTapes, Whole, type Scene } from '../drawing/Drawing.tsx';
import d from '../drawing/drawing.module.css';
import { Heading, TapeLabel } from '../drawing/Things.tsx';
import { touches } from '../move/view.ts';
import type { Box } from '../plan/flat.ts';
import { NAME_GROWS } from '../plan/sizes.ts';
import { isDashed } from '../tell.ts';
import { EDGE, OVERLAP, PAPERS, pagesFor, type Cut, type PaperName } from './pages.ts';
import s from './paper.module.css';

const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
type SheetsProps = { scene: Scene; by: By; at: Date };

/** The pages for each size of paper. The style sheet shows the ones for whatever is chosen in the print window. */
export const Sheets = (p: SheetsProps) => <div className={s.printout}>{(Object.keys(PAPERS) as PaperName[]).map((paper) => <Pages key={paper} {...p} paper={paper} />)}</div>;

function Pages({ scene, by, at, paper }: SheetsProps & { paper: PaperName }) {
  const { site, plan, w } = scene;
  const cut = pagesFor(plan, PAPERS[paper]);
  const many = cut.pages.length > 1;
  const leads = [...w.leads.values()];
  return (
    <div className={s[paper]}>
      {cut.pages.map((page, i) => (
        <section key={i} className={s.page}>
          <header className={s.head}>
            <div>
              <h1>{site.name}<small>How everything connects{by === 'room' && ', room by room'}</small></h1>
              <p>{leads.length > 0 && 'The number on a lead is the port it comes from.'}{leads.some((k) => isDashed(k.role)) && ' A broken line is a second cable, or a second way round.'}{leads.some((k) => k.look) && ' Yellow tape needs a look.'}</p>
            </div>
            <div className={s.when}>{many && <strong>Page {i + 1} of {cut.pages.length}</strong>}<span>Printed {day.format(at)}</span></div>
            {many && <Whereabouts cut={cut} scene={scene} now={i} />}
          </header>
          <Part scene={scene} page={page} size={cut.size} />
        </section>
      ))}
    </div>
  );
}

/** The map in small, with this page picked out. */
const Whereabouts = ({ cut, scene, now }: { cut: Cut; scene: Scene; now: number }) => (
  <svg className={s.whereabouts} viewBox={`0 0 ${scene.plan.w} ${scene.plan.h}`} aria-hidden="true">
    {scene.plan.areas.filter((a) => a.kind !== 'group').map((a) => <rect key={a.id} className={s.shape} x={a.x} y={a.y} width={a.w} height={a.h} />)}
    {cut.pages.map((p, i) => <rect key={i} className={i === now ? s.now : s.other} x={p.x} y={p.y} width={p.w} height={p.h} />)}
  </svg>
);

/** As much of the map as goes on one page, and a little of what comes after it. */
function Part({ scene, page, size }: { scene: Scene; page: Cut['pages'][number]; size: Cut['size'] }) {
  const { plan, w } = scene;
  const box: Box = { x: page.x - EDGE, y: page.y - EDGE, w: page.w + 2 * EDGE + (page.right === null ? 0 : OVERLAP), h: page.h + 2 * EDGE + (page.below === null ? 0 : OVERLAP) };
  const here = (b: Box): boolean => touches(box, b);
  return (
    <svg className={s.map} viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="xMinYMin meet" aria-hidden="true">
      <svg width={box.w} height={box.h} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className={d.paper} style={linesAt(plan, 1, NAME_GROWS)}>
        {plan.areas.map((a) => a.kind === 'room' && here(a) && <rect key={a.id} className={d.room} x={a.x} y={a.y} width={a.w} height={a.h} rx={10} />)}
        {plan.rules.map((r) => <path key={r.y} className={d.rule} d={`M${r.x} ${r.y}h${r.w}`} />)}
        <Cables plan={plan} w={w} seen={box} k={1} corner={6} dead={null} dark={false} plain={false} />
        <path className={d.underTape} d={underTapes(plan)} />
        {plan.headings.filter((h) => here({ x: h.x, y: h.y, w: h.w, h: 30 })).map((h) => <Heading key={h.id} at={h} type={NAME_GROWS} />)}
        {[...plan.things.values()].filter(here).map((t) => <Whole key={t.id} scene={scene} at={t} type={NAME_GROWS} paper />)}
        {plan.tapes.filter(here).map((t) => <TapeLabel key={tapeKey(t)} tape={t} look={t.leads.some((id) => w.leads.get(id)?.look)} type={NAME_GROWS} />)}
        {page.right !== null && <path className={s.cut} d={`M${page.x + page.w} ${box.y}v${box.h}`} />}
        {page.below !== null && <path className={s.cut} d={`M${box.x} ${page.y + page.h}h${box.w}`} />}
      </svg>
      {page.right !== null && <text className={s.next} transform={`translate(${box.w + 15} ${box.h / 2}) rotate(90)`} dy="0.35em">Page {page.right + 1} carries on here</text>}
      {page.below !== null && <text className={s.next} transform={`translate(${box.w / 2} ${box.h + 15})`} dy="0.35em">Page {page.below + 1} carries on here</text>}
    </svg>
  );
}
