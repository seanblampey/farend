// Where the written record meets what the network says right now.
// The work is done in the files under ./live/. Everything the pages and the server need comes through here.
export type { DeviceLive, HostMatch, PortLive, Sentence, Suggestion, Target } from './live/types.ts';
export { deviceLive, matchHosts } from './live/match.ts';
export { switchFor } from './live/switches.ts';
export { matchPorts } from './live/ports.ts';
export { portLive, portsInUse, spareOn, spareWords, type Spare } from './live/state.ts';
export { twinsOf } from './live/equipment.ts';
export { bareJack, hostName, type BareJack } from './live/jack.ts';
export { suggestions, turnedDown } from './live/suggest/index.ts';
export { mergeScan } from './live/merge.ts';
export { hostTitle, hostnameOf, isNameless, linkOf, mainIp, modelWords, plainIp } from './live/names.ts';
export { isNetwork } from './live/equipment.ts';
export { isUnreal } from './live/port-names.ts';
export { isVisitor } from './live/visitors.ts';
export { handover } from './live/handover.ts';
