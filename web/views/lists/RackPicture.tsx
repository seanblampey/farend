// A small picture of a site's first rack, so a place can be recognised before its name is read.
import { useEffect, useRef, useState } from 'react';
import type { Site, SiteCard } from '../../../shared/schema.ts';
import { useSession } from '../../app/session.tsx';
import { RackDrawing } from '../../draw/RackDrawing.tsx';
import { RackIcon } from '../../ui/index.ts';
import { turns } from './in-turn.ts';
import s from './sites.module.css';

/** A drawing needs the whole record, and past this size that is a lot to fetch for a picture the size of a matchbox. */
const MOST_DEVICES = 1000;
const fetching = turns(3);
/** One a frame. A full rack is over a thousand shapes, and scrolling matters more. */
const drawing = turns(1);
const frame = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); });
/** Kept until the site changes, so coming back to the list shows them straight away. */
const kept = new Map<string, { at: string; site: Site }>();
const have = (id: string, at: string): Site | null => { const k = kept.get(id); return k?.at === at ? k.site : null; };

export function RackPicture({ card: { id, updatedAt, racks, devices } }: { card: SiteCard }) {
  const { backend } = useSession();
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [site, setSite] = useState<Site | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new IntersectionObserver((seen) => setNear(seen.at(-1)?.isIntersecting ?? false), { rootMargin: '400px 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!near) { setSite(null); return; } // rows far off the screen hold no drawing
    if (!racks || devices > MOST_DEVICES) return;
    let wanted = true;
    void (async () => {
      const found = have(id, updatedAt) ?? await fetching(async () => (await backend.site(id)).site, () => wanted).catch(() => null); // no picture is not worth a message
      if (!found) return;
      kept.set(id, { at: updatedAt, site: found });
      await drawing(async () => { await frame(); if (wanted) setSite(found); }, () => wanted);
    })();
    return () => { wanted = false; };
  }, [near, backend, id, updatedAt, racks, devices]);
  const rack = site && [...site.racks].sort((a, b) => a.order - b.order)[0];
  return <span ref={box} className={s.picture} aria-hidden="true">{site && rack ? <RackDrawing site={site} rackId={rack.id} /> : <RackIcon size={26} />}</span>;
}
