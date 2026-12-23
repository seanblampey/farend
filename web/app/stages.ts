// The eight steps of a scan, in words. One for each wire.
import { STAGES, type Stage, type StageId } from '../../shared/schema.ts';

export const STAGE_WORDS: Record<StageId, { name: string; doing: string }> = {
  network: { name: 'Network', doing: 'Finding which network this is' },
  sweep: { name: 'Roll call', doing: 'Calling every address' },
  addresses: { name: 'Hardware', doing: 'Reading hardware addresses' },
  names: { name: 'Names', doing: 'Asking each one its name' },
  services: { name: 'Open doors', doing: 'Seeing what each one offers' },
  switches: { name: 'Switches', doing: 'Asking the switches' },
  cables: { name: 'Cables', doing: 'Matching devices to ports' },
  kinds: { name: 'What it is', doing: 'Working out what each one is' },
};
/** All eight, in order, filling in any not reported yet. */
export const sortStages = (stages: Stage[]): Stage[] => STAGES.map((id) => stages.find((s) => s.id === id) ?? { id, state: 'waiting', progress: 0, note: '' });
