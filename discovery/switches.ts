// Step 6 of a scan: asks switches, routers and UniFi consoles what is plugged into them.
// STUB: signatures are final, bodies are being built. See docs/DESIGN.md.
import type { DeviceKind, Host, NameSource, NewCredential, SwitchView } from '../shared/schema.ts';

/** Something a switch, router or console told us about a device. Merged into the hosts we found ourselves. */
export type HostHint = {
  mac: string;
  ip: string;
  name: string;
  source: NameSource;
  maker: string;
  model: string;
  system: string;
  kind: DeviceKind | null;
  /** Host key (hardware address with dashes, see hostKey in ./hosts.ts) of the access point it is on, or ''. */
  wifiVia: string;
  /** Plain words, e.g. 'The UniFi console says it is an access point'. */
  because: string;
  /** Seen just now, as opposed to remembered. */
  online: boolean;
};
export type SwitchAnswers = { switches: SwitchView[]; hints: HostHint[]; /** Plain-word problems, e.g. 'The UniFi console at 10.0.0.1 did not accept that key.' */ problems: string[] };

export async function askSwitches(_input: {
  hosts: Host[];
  credentials: NewCredential[];
  speed: 'gentle' | 'normal';
  signal?: AbortSignal;
  onProgress?: (progress: number, note: string) => void;
}): Promise<SwitchAnswers> { return { switches: [], hints: [], problems: [] }; }
