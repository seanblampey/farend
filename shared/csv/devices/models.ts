// Which equipment a maker and a model in a sheet mean, and what to draw when nobody has heard of it.
import { portsOf } from '../../faceplate.ts';
import { GENERIC } from '../../library/generic.ts';
import { findModel, LIBRARY, standIn } from '../../library/index.ts';
import { codeFor } from '../../live/suggest/ids.ts';
import { lookup } from '../../lookup.ts';
import type { CableEnd, Device, DeviceKind, Site, Template } from '../../schema.ts';
import { key } from '../rules.ts';
import type { Said } from './rows.ts';

/** Drawn as something general, so nobody has said which model it is yet. */
export const isGeneral = (t: Template | undefined): boolean => !t || (!t.maker && !t.custom);

export class Models {
  private byWords = new Map<string, Template>();
  private exact = new Map<string, Template>();
  /** Everything the site has, and what gets added to it. */
  readonly templates: Record<string, Template>;
  readonly added = new Map<string, Template>();

  constructor(site: Site) {
    this.templates = { ...site.templates };
    for (const t of [...LIBRARY].reverse().concat(Object.values(site.templates))) { this.byWords.set(`${key(t.maker)}/${key(t.model)}`, t); this.exact.set(`${t.maker}/${t.model}`, t); }
  }

  /** Marks a type as used, so that it goes into the site before anything that needs it. */
  use(t: Template): Template {
    if (!this.templates[t.id]) { this.templates[t.id] = t; this.added.set(t.id, t); }
    return this.templates[t.id];
  }

  /** The type a row names, or null when it names none. `drawn` is what the device looks like now. */
  named({ maker, model, ours }: Said, kind: DeviceKind, drawn: Template | null): Template | null {
    if (!model) return null;
    const known = this.exact.get(`${maker}/${model}`) ?? (ours ? undefined : this.byWords.get(`${key(maker)}/${key(model)}`) ?? findModel(maker, model) ?? undefined);
    if (known) return this.templates[known.id] ?? known;
    // Farend's own words stay word for word. It is still drawn as the real thing where there is one.
    return this.withNames(drawn && !isGeneral(drawn) ? drawn : findModel(maker, model) ?? drawn ?? this.general(kind, model), maker, model, kind);
  }

  /** What to draw for something nobody has named the model of. The words can say how many ports it has, and whether they give power. */
  general(kind: DeviceKind, words: string): Template {
    const usual = standIn(kind, Number(/\b(\d{1,2})(?:[ -]?(?:ports?|way)|p)\b/i.exec(words)?.[1] ?? 0));
    const t = (/(?<!\b(?:no|non|not|without)[ -])\bpoe\b/i.test(words) && GENERIC.find((x) => x.id === `${usual.id}-poe`)) || usual;
    return this.templates[t.id] ?? t;
  }

  /** The same drawing under another name. */
  withNames(t: Template, maker: string, model: string, kind: DeviceKind): Template {
    if (t.maker === maker && t.model === model) return t;
    const id = `t_${codeFor([t.id, maker, model, kind].join('\n'))}`;
    return this.templates[id] ?? { ...t, id, maker, model, kind, source: '', custom: true };
  }
}

const endsOn = (site: Site, d: Device): Extract<CableEnd, { type: 'port' }>[] =>
  (lookup(site).cablesOf.get(d.id) ?? []).flatMap((c) => [c.a, c.b]).filter((e) => e.type === 'port').filter((e) => e.deviceId === d.id);
/** Only a patch panel can have cables on its back, so with some there it can't become anything else. */
export const hasBack = (site: Site, d: Device): boolean => endsOn(site, d).some((e) => e.side === 'back');
/** Whether every cable and every label on a device still has its port on another drawing. */
export const keepsPorts = (site: Site, d: Device, t: Template): boolean => { const have = portsOf(t); return [...endsOn(site, d).map((e) => e.portId), ...Object.keys(d.ports)].every((id) => have.has(id)); };
