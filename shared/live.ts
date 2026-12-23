// Where the written record meets what the network says right now.
// The work is done in the files under ./live/. Everything the pages and the server need comes through here.
export type { DeviceLive, HostMatch, PortLive, Sentence, Suggestion, Target } from './live/types.ts';
export { deviceLive, matchHosts } from './live/match.ts';
export { switchFor } from './live/switches.ts';
export { matchPorts } from './live/ports.ts';
export { portLive, spareOn, spareWords, type Spare } from './live/state.ts';
export { twinsOf } from './live/equipment.ts';
export { bareJack, hostName, type BareJack } from './live/jack.ts';
export { suggestions } from './live/suggest/index.ts';
export { mergeScan } from './live/merge.ts';
export { handover } from './live/handover.ts';
