// What to draw something on the network as.
import { findModel, standIn } from '../../library/index.ts';
import type { DeviceKind, Host, Site, SwitchView, Template } from '../../schema.ts';
import { isNetwork } from '../equipment.ts';
import { SILENT } from '../match.ts';
import { modelWords } from '../names.ts';
import { isUnreal } from '../port-names.ts';

export type DrawnAs = {
  kind: DeviceKind;
  template: Template;
  /** The site doesn't have this drawing yet. */
  isNew: boolean;
  /** Which model it says it is. '' when it doesn't say. */
  model: string;
  /** What to write in its notes when we have no drawing of that model. */
  note: string;
};

/** The real model when we have it, otherwise something of the right kind and size. */
export function drawnAs(site: Site, h: Host, view: SwitchView | null | undefined): DrawnAs {
  const ports = view?.ports.filter((p) => isNetwork(p.kind) && !isUnreal(p.name)).length ?? 0;
  const [maker, name] = [(h.maker || view?.maker || '').trim(), (h.model || view?.model || '').trim()];
  const real = name ? findModel(maker, name) : null;
  const kind = real?.kind ?? (SILENT.has(h.kind) ? 'other' : h.kind);
  const drawn = real ?? standIn(kind, ports);
  const template = site.templates[drawn.id];
  const model = modelWords(maker, name);
  return { kind, template: template ?? drawn, isNew: !template, model, note: model && !real ? `Model, as it gave it to the network: ${model}` : '' };
}
