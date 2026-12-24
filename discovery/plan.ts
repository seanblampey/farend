// What there is to scan from here, and whether what somebody asks for can be scanned. Nothing in this file sends anything.
import { type TargetPlan, planTargets } from '../shared/addresses.ts';
import type { NetworkChoice } from '../shared/schema.ts';
import type { ScanOptions } from './index.ts';
import { ScanError } from './net/errors.ts';
import { chooseNetworks } from './net/interfaces.ts';
import { type System, realSystem } from './net/system.ts';

export { ScanError };

/** Networks this machine is connected to, best guess first. */
export async function listNetworks(system: System = realSystem()): Promise<NetworkChoice[]> {
  return chooseNetworks(await system.adapters(), await system.gateways().catch(() => []));
}

/** The addresses to call, or a ScanError that says what to change. */
export function planFor({ targets, allowPublic, allowOwn }: Pick<ScanOptions, 'targets' | 'allowPublic' | 'allowOwn'>): TargetPlan {
  const plan = planTargets(targets, { public: allowPublic, own: allowOwn });
  if (plan.problem || !plan.count) throw new ScanError(plan.problem || 'Choose a network to scan first.');
  return plan;
}

const HALF_AN_HOUR = 30 * 60_000;
/** The longest one address can take, in ms: it belongs to a device beyond a router that never answers a door. */
const SLOWEST = { gentle: 10_000, normal: 500 };

/** How long a scan may take, in ms. One that is still going after that is stuck. */
export function longestScan({ targets, speed }: Pick<ScanOptions, 'targets' | 'speed'>): number {
  const plan = planTargets(targets, { public: true, own: true });
  return plan.problem ? HALF_AN_HOUR : Math.max(HALF_AN_HOUR, plan.count * SLOWEST[speed]); // the scan will say what is wrong with them
}
