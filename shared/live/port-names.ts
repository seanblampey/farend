// Reads the names switches give their own ports: 'Gi1/0/17', 'ge-0/0/16', 'swp17', 'Slot: 0 Port: 17 Gigabit - Level'.

export type PortName = {
  /** The port's own number: 17 in 'Gi1/0/17'. */
  n: number;
  /** Ports in the same series are numbered together: 'gi1/0' for 'Gi1/0/17'. */
  series: string;
  /** Which switch of a stack. 0 when the name does not say. */
  unit: number;
  /** This style always counts from zero. */
  fromZero: boolean;
  /** Named as a plug-in module, or as something quicker than everyday copper. */
  fast: boolean;
};

/** Interfaces that exist only in software. */
const UNREAL = /^(vl(an)?[\s._-]?(\d|if|interface)|(in)?lo(opback)?[\s_-]?\d*$|null|po\d|port-?channel|lag|ae\d|bond|br\d|br-|bridge|trk|eth-trunk|tun|cpu|stack|irb|vme|ppp|wlan|wl\d|ath\d|ra\d|dummy|docker|veth|virbr|sit\d|gre)/;
const FAST = /^(te|ten-?gig\w*|xg\w*|x|xe|xle|twe|twenty\w*|fo|forty\w*|hu|hundred\w*|q?sfp.*|\d{2,}g\w*)$/;
export const isManagement = (name: string): boolean => /^(mgmt|management|me|meth|fxp|ma|oob|oobm)[\s_-]?[\d/]*$/i.test(name.trim());

/** Interfaces with a dot and a number on the end ('eth0.10') are a slice of a real one. */
export const isUnreal = (name: string): boolean => {
  const s = name.trim().toLowerCase();
  return UNREAL.test(s) || (/\d\.\d+$/.test(s) && !/^port\d/.test(s));
};

export function readPortName(name: string): PortName | null {
  const s = name.trim().toLowerCase().replace(/\s+:\s.*$/, ''); // TP-Link adds ' : copper'
  if (!s || isUnreal(s) || isManagement(s)) return null;
  const read = (type: string, path: string, n: string): PortName => {
    const parts = path.split(/[/.:]/).filter(Boolean);
    return { n: Number(n), series: type + parts.join('/'), unit: Number(parts[0] ?? 0), fromZero: false, fast: FAST.test(type) };
  };
  let m = /^(fe|ge|mge|xe|xle|et)-(\d+\/\d+\/)(\d+)/.exec(s); // Juniper, where 'et' is 40 Gb and up
  if (m) return { ...read(m[1], m[2], m[3]), fromZero: true, fast: ['xe', 'xle', 'et'].includes(m[1]) };
  m = /^port(\d+\.\d+\.)(\d+)$/.exec(s); // Allied Telesis
  if (m) return read('port', m[1], m[2]);
  m = /^(q?sfp(?:-sfp)?(?:28|56|plus|\+)?)[\s-]*(\d+)(?:-\d+)*$/.exec(s); // MikroTik and UniFi; 'qsfpplus1-1' is the first lane of cage 1
  if (m) return read(m[1], '', m[2]);
  m = /\bport\s*[:#]?\s*((?:\d+\/)*)(\d+)\b/.exec(s); // 'Port 17', 'unit 1 port 17', 'Slot: 0 Port: 17 Gigabit'
  if (m) return read('port', m[1] || `${/\bunit\s*[:#]?\s*(\d+)/.exec(s)?.[1] ?? ''}`, m[2]);
  m = /^([a-z][a-z_ -]*?|\d+(?:\.\d+)?g[a-z]*)[\s_-]*((?:\d+\/)*)(\d+)$/.exec(s); // 'Gi1/0/17', 'swp17', 'A1', '10GE1/0/1'
  if (m) return read(m[1], m[2], m[3]);
  m = /^(\d+\/)([a-z]+)(\d+)$/.exec(s); // Netgear: '1/g17'
  if (m) return read(m[2], m[1], m[3]);
  m = /^((?:\d+[/:])*)(\d+)$/.exec(s); // '17', '1/0/17', and '1:17' on an Extreme
  return m ? read('', m[1], m[2]) : null;
}

/** The number printed beside a port: 17 for '17', '17F', '17/LAN' and '17 PoE in'. null for words alone, for speeds such as '10G', and for 'SFP+ 1', which is only its place in a row. */
export function printedNumber(label: string): number | null {
  const m = /^(\d+)(?!\d|\.\d|\s*[GM]\b)/i.exec(label.trim());
  return m && Number(m[1]);
}
