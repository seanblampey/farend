// The first scan of a new site looks where the network page would have looked by itself: at the scanner's best guess.
import { planTargets } from '../../../shared/addresses.ts';
import { emptyLive } from '../../../shared/make.ts';
import type { Credential, NetworkChoice, ScanRequest } from '../../../shared/schema.ts';
import { placeWords, requestFor, startWith } from '../network/find/choices.ts';

/** `where` is what it will look at, in words: 'Wired, 10.20.0.0/24'. */
export type FirstScan = { request: ScanRequest; where: string };

/** null when nobody can say which network to start with, so a person has to choose. */
export function firstScan(networks: NetworkChoice[], logins: Credential[]): FirstScan | null {
  const choices = startWith(networks, logins, emptyLive(''));
  const plan = planTargets([...choices.ticked, choices.typed], { public: true });
  return plan.targets.length && !plan.problem ? { request: requestFor(choices, plan), where: placeWords(plan.targets, networks) } : null;
}
