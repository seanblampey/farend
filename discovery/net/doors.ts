// Ports that must be left alone. Every connection and datagram the scanner makes asks here first.

/** Printers print whatever arrives on these. */
const isPrintPort = (port: number): boolean => port >= 9100 && port <= 9107;
/** Machines that run pumps, valves and buildings. Some of them stop when something unexpected connects. */
const MACHINES = new Set([102, 502, 1911, 4840, 9600, 20_000, 44_818, 47_808]);

const isPort = (port: number): boolean => Number.isInteger(port) && port > 0 && port <= 65_535;

/** May we send it anything? */
export const mayTalk = (port: number): boolean => isPort(port) && !isPrintPort(port) && !MACHINES.has(port);
/** May we see whether it is open, sending nothing? */
export const mayKnock = (port: number): boolean => port === 9100 || mayTalk(port);
