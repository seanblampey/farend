// What a row changes about a device on record, and what is left for a person to choose.
import { templateOf } from '../../lookup.ts';
import type { Device, DeviceKind, DevicePatch, Rack, Site, Template } from '../../schema.ts';
import type { DeviceFact } from '../columns.ts';
import type { Problem } from '../limits.ts';
import type { Fact } from './facts.ts';
import type { Fitting } from './fit.ts';
import { hasBack, isGeneral, keepsPorts, type Models } from './models.ts';
import type { Said } from './rows.ts';

/** Something the sheet and the record don't agree on. */
export type Difference = {
  /** The same every time a sheet is read, for saying that this one goes the other way. */
  id: string;
  device: string;
  fact: DeviceFact;
  was: string;
  now: string;
  /** Whether what the sheet says goes in. */
  use: boolean;
  row: number;
};
export type Choices = {
  /** Which of the two wins where they differ. A list saved from Farend has been worked on since, so there it is the sheet, and otherwise the record. */
  keep?: 'sheet' | 'record';
  /** Differences that go the other way. */
  flip?: string[];
  /** Racks to make, by the name the sheet has for them, with how many units tall they are. */
  racks?: Record<string, number>;
};

export class Changes {
  readonly differs: Difference[] = [];
  private flips: Set<string>;
  private site: Site;
  private models: Models;
  private fitting: Fitting;
  private problems: Problem[];
  private isSheet: boolean;

  constructor(site: Site, models: Models, fitting: Fitting, problems: Problem[], isSheet: boolean, flip: string[]) {
    this.site = site; this.models = models; this.fitting = fitting; this.problems = problems; this.isSheet = isSheet; this.flips = new Set(flip);
  }

  /** What changes, apart from its place. `moves` is whether what the row says about that counts. */
  from(d: Device, s: Said, facts: Fact[]): { patch: DevicePatch; moves: boolean } {
    const patch: DevicePatch = {};
    const used = new Set<DeviceFact>();
    for (const { fact, is, was, now, patch: more } of facts) {
      if (is === 'same') continue;
      const id = `${d.id}:${fact}`;
      const use = is === 'blank' || this.isSheet !== this.flips.has(id);
      if (is === 'differs') this.differs.push({ id, device: d.name, fact, was, now, use, row: s.n });
      if (use) { used.add(fact); Object.assign(patch, more); }
    }
    if (patch.kind && d.kind === 'patch-panel' && hasBack(this.site, d)) {
      this.problems.push({ row: s.n, message: `${d.name} has cables on its back, so it stays a patch panel.` });
      delete patch.kind;
    }
    const t = this.redraw(d, s, patch.kind ?? d.kind, used.has('model'));
    if (t) {
      patch.templateId = this.models.use(t).id;
      this.fitting.put({ ...d, ...patch });
    }
    return { patch, moves: used.has('place') };
  }

  /** What it is drawn as from now on, if that changes. */
  private redraw(d: Device, s: Said, kind: DeviceKind, isNamed: boolean): Template | null {
    const now = templateOf(this.site, d);
    const rack: Rack | undefined = d.place.type === 'rack' ? this.site.racks.find((r) => d.place.type === 'rack' && r.id === d.place.rackId) : undefined;
    const fits = (t: Template): boolean => keepsPorts(this.site, d, t) && (!rack || !this.fitting.why({ ...d, templateId: t.id }, rack, t));
    if (isNamed) {
      const t = this.models.named(s, kind, now);
      // The real thing where its cables have somewhere to go. Otherwise the drawing stays, under its new name.
      return !t || t.id === now.id ? null : fits(t) ? t : this.models.withNames(now, s.maker, s.model, kind);
    }
    if (kind === d.kind || !isGeneral(now) || s.model) return null;
    const t = this.models.general(kind, `${s.kindWords} ${d.name}`);
    return t.id !== now.id && fits(t) ? t : null;
  }
}
