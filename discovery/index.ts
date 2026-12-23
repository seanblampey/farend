// Looks at a network and reports what is on it. Runs with an ordinary user account: no admin rights needed.
// STUB: signatures are final, bodies are being built. See docs/DESIGN.md.
import type { NetworkChoice, NewCredential, ScanReport, Stage } from '../shared/schema.ts';

export type ScanOptions = {
  targets: string[];
  speed: 'gentle' | 'normal';
  services: boolean;
  /** Logins for asking switches what is plugged in. Never logged and never put in the report. */
  credentials: NewCredential[];
  signal?: AbortSignal;
  onStages?: (stages: Stage[]) => void;
  /** Called as each device turns up, with the best name so far. */
  onFound?: (found: { key: string; label: string; total: number }) => void;
  /** Allow addresses that belong to the public internet. Off unless the person running Farend turned it on. */
  allowPublic?: boolean;
};

export class ScanError extends Error {}

/** Networks this machine is connected to, best guess first. */
export async function listNetworks(): Promise<NetworkChoice[]> { return []; }

/** Runs all eight steps. Rejects with ScanError (plain message) for bad targets, or an AbortError when stopped. */
export async function runScan(_options: ScanOptions): Promise<ScanReport> { throw new ScanError('Scanning is not built yet.'); }

/** Checks one saved login. `address` is required for SNMP and ignored for UniFi, which carries its own. */
export async function testCredential(_credential: NewCredential, _address: string): Promise<{ ok: boolean; message: string }> {
  return { ok: false, message: 'Not built yet.' };
}
