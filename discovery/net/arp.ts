// Reads the table of hardware addresses each operating system keeps for its neighbours.
// These only turn text into entries. Fetching the text is up to ./system.ts, so tests never look at a real network.
import { tidyMac } from '../../shared/make.ts';
import { ipToInt } from './addresses.ts';
import { isGroupMac } from './mac.ts';

export type ArpEntry = {
  ip: string;
  mac: string;
  /** The adapter's name on Linux and macOS, or this computer's address on it on Windows. */
  adapter: string;
};

const entry = (ip: string, rawMac: string, adapter: string): ArpEntry[] => {
  const mac = tidyMac(rawMac);
  return mac && mac !== '00:00:00:00:00:00' && !isGroupMac(mac) ? [{ ip, mac, adapter }] : [];
};
const isV4 = (ip: string): boolean => ipToInt(ip) != null;

/** /proc/net/arp. Bit 2 of the flags means the neighbour really answered. */
export function parseLinuxArp(text: string): ArpEntry[] {
  return text.split('\n').flatMap((line) => {
    const [ip, , flags, mac, , adapter] = line.trim().split(/\s+/);
    return adapter && isV4(ip) && Number(flags) & 2 ? entry(ip, mac, adapter) : [];
  });
}

/** 'ip -6 neigh'. */
export function parseLinuxNeighbours(text: string): ArpEntry[] {
  return text.split('\n').flatMap((line) => {
    const m = /^([0-9a-f:]+) dev (\S+) lladdr (\S+)(?: \S+)* (?:REACHABLE|STALE|DELAY|PROBE|PERMANENT)\s*$/.exec(line.trim());
    return m ? entry(m[1], m[3], m[2]) : [];
  });
}

/** 'arp -an' on macOS and BSD. Leading zeros are missing, and '(incomplete)' means no answer. */
export function parseMacArp(text: string): ArpEntry[] {
  return text.split('\n').flatMap((line) => {
    const m = /\(([\d.]+)\) at ([0-9a-f:]+) on (\S+)/i.exec(line);
    return m && isV4(m[1]) ? entry(m[1], m[2], m[3]) : [];
  });
}

/** 'arp -a' on Windows. The words change with the language, so go by shape: an address, then six pairs with dashes. */
export function parseWindowsArp(text: string): ArpEntry[] {
  let adapter = '';
  return text.split('\n').flatMap((line) => {
    const heading = /([\d.]+)\s+---\s+0x/i.exec(line);
    if (heading) { adapter = heading[1]; return []; }
    const m = /^\s*([\d.]+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})(?:\s|$)/i.exec(line);
    return m && isV4(m[1]) ? entry(m[1], m[2], adapter) : [];
  });
}
