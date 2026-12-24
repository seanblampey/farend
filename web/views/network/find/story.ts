// What to say about a scan, and what its eight wires show, whichever way it went.
import type { Advice, Stage } from '../../../../shared/schema.ts';
import { count } from '../../../../shared/words.ts';
import { STAGE_WORDS } from '../../../app/stages.ts';

/** '38 seconds', 'about 4 minutes', 'about 2 hours' */
export function tookWords(startedAt: string, finishedAt: string): string {
  const seconds = Math.max(1, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000));
  if (!Number.isFinite(seconds)) return '';
  if (seconds < 100) return count(seconds, 'second');
  const minutes = Math.round(seconds / 60);
  return minutes < 90 ? `about ${count(minutes, 'minute')}` : `about ${count(Math.round(minutes / 60), 'hour')}`;
}

/** What came of a scan in one breath, for someone who isn't looking at it: '36 things answered. 1 isn’t in the record, and 3 things need a look.' */
export function newsWords(answered: number, isSilent: boolean, unrecorded: number, worries: number): string {
  if (isSilent) return answered ? 'Nothing else answered the scan.' : 'Nothing answered the scan.'; // the computer that asked can hear itself
  const news = [unrecorded > 0 && `${count(unrecorded, 'isn’t', 'aren’t')} in the record`, worries > 0 && `${count(worries, 'thing needs', 'things need')} a look`].filter(Boolean);
  return `${count(answered, 'thing')} answered. ${news.length ? `${news.join(', and ')}.` : 'Nothing needs doing.'}`;
}

/** What a running scan is doing right now. Until the next step starts, and after the very last one, that is still the step before. */
export function doingNow(stages: Stage[]): string {
  const begun = stages.filter((s) => s.state !== 'waiting' && s.state !== 'skipped');
  const step = begun.find((s) => s.state === 'running') ?? begun.at(-1);
  return step ? STAGE_WORDS[step.id].doing : 'Getting ready';
}

/** Splits 'The scan was stopped. Nothing from it was saved.' into something big to read first and the rest. */
export function headline(message: string): { title: string; text: string } {
  const end = message.search(/\.\s/);
  return end < 0 ? { title: message.replace(/\.$/, ''), text: '' } : { title: message.slice(0, end), text: message.slice(end + 1).trim() };
}

/** Whether a person ended it, which is not something going wrong. */
export const wasStopped = (message: string): boolean => message.startsWith('The scan was stopped');

/** The wires as they were when a scan ended early. The step it was on is marked, and the ones it never reached stay dark. */
export const cutShort = (stages: Stage[], byPerson: boolean): Stage[] =>
  stages.map((s) => (s.state === 'running' ? { ...s, state: byPerson ? 'skipped' : 'failed', note: byPerson ? 'Stopped here' : '' } : s));

type AdviceSpot = 'scan' | 'found' | 'switches';
/** Where each thing the scanner can say belongs. The ids are the ones in discovery/fingerprint/advice.ts, and anything else goes beside the scan. */
const SPOTS: Record<string, AdviceSpot> = {
  'could-not-ask': 'switches', 'ask-the-switches': 'switches', 'ask-unifi': 'switches', 'no-switch': 'switches',
  'answers-for-others': 'found', 'many-addresses': 'found', 'turned-away': 'found', 'no-ping': 'found', 'made-up-hardware': 'found',
};
/** Advice goes where a person can act on it: beside the scan, over the list of what was found, or with the logins for switches. */
export function placeAdvice(list: Advice[], hasList: boolean): Record<AdviceSpot, Advice[]> {
  const spots: Record<AdviceSpot, Advice[]> = { scan: [], found: [], switches: [] };
  for (const a of list) {
    const spot = SPOTS[a.id.replace(/-\d+$/, '')] ?? 'scan'; // some come more than once and are numbered
    spots[spot === 'found' && !hasList ? 'scan' : spot].push(a);
  }
  return spots;
}
