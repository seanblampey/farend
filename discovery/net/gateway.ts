// Finds the router that leads off a network, from what each operating system prints. Text in, answers out.
import { intToIp, ipToInt } from '../../shared/addresses.ts';

export type Gateway = {
  ip: string;
  /** The adapter's name, or '' on Windows, which gives this computer's own address instead. */
  adapter: string;
  local: string;
  /** Lower is preferred. */
  metric: number;
};

const real = (ip: string): boolean => (ipToInt(ip) ?? 0) > 0;
const best = (list: Gateway[]): Gateway[] => list.sort((a, b) => a.metric - b.metric);

/** /proc/net/route, where addresses are written in the computer's own byte order. */
export function parseLinuxRoutes(text: string, littleEndian = true): Gateway[] {
  return best(text.split('\n').flatMap((line) => {
    const [adapter, to, via, , , , metric, mask] = line.trim().split(/\s+/);
    if (to !== '00000000' || mask !== '00000000' || !/^[0-9A-F]{8}$/i.test(via)) return [];
    const bytes = via.match(/../g) as string[];
    const ip = intToIp(Number.parseInt((littleEndian ? bytes.reverse() : bytes).join(''), 16));
    return real(ip) ? [{ ip, adapter, local: '', metric: Number(metric) || 0 }] : [];
  }));
}

/** 'netstat -rn -f inet' on macOS and BSD. The first default route is the one in use. */
export function parseMacRoutes(text: string): Gateway[] {
  return text.split('\n').map((line) => line.trim().split(/\s+/)).filter(([to, via]) => to === 'default' && real(via ?? ''))
    .map(([, ip, , ...rest], metric) => ({ ip, adapter: rest.findLast((x) => /^[a-z]+\d+$/i.test(x)) ?? '', local: '', metric }));
}

/** 'route -n get default' on macOS. */
export function parseMacRouteGet(text: string): Gateway[] {
  const field = (name: string): string => new RegExp(`^\\s*${name}: (\\S+)`, 'm').exec(text)?.[1] ?? '';
  return real(field('gateway')) ? [{ ip: field('gateway'), adapter: field('interface'), local: '', metric: 0 }] : [];
}

/** 'route print -4' on Windows. Working routes have five columns; the words around them change with the language. */
export function parseWindowsRoutes(text: string): Gateway[] {
  return best(text.split('\n').flatMap((line) => {
    const m = /^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s*$/.exec(line);
    return m && real(m[1]) && real(m[2]) ? [{ ip: m[1], adapter: '', local: m[2], metric: Number(m[3]) }] : [];
  }));
}
