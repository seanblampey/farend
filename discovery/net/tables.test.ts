// What each operating system prints, as fixtures. The real commands are never run here.
import { describe, expect, it } from 'vitest';
import { parseLinuxArp, parseLinuxHeard, parseLinuxNeighbours, parseMacArp, parseWindowsArp } from './arp.ts';
import { parseLinuxRoutes, parseMacRouteGet, parseMacRoutes, parseWindowsRoutes } from './gateway.ts';

describe('Linux', () => {
  it('reads the ARP table and leaves out addresses that never answered', () => {
    const table = [
      'IP address       HW type     Flags       HW address            Mask     Device',
      '10.20.0.1        0x1         0x2         00:00:5E:00:53:01     *        eth0',
      '10.20.0.2        0x1         0x6         00:00:5e:00:53:02     *        eth0',
      '10.20.0.9        0x1         0x0         00:00:00:00:00:00     *        eth0',
      '10.20.0.10       0x1         0x0         00:00:5e:00:53:0a     *        eth0', // answered once, does not any more
      '10.20.0.255      0x1         0x2         ff:ff:ff:ff:ff:ff     *        eth0',
      '224.0.0.251      0x1         0x2         01:00:5e:00:00:fb     *        eth0',
      '172.17.0.2       0x1         0x2         02:42:ac:11:00:02     *        docker0',
      '',
    ].join('\n');
    expect(parseLinuxArp(table)).toEqual([
      { ip: '10.20.0.1', mac: '00:00:5e:00:53:01', adapter: 'eth0' },
      { ip: '10.20.0.2', mac: '00:00:5e:00:53:02', adapter: 'eth0' },
      { ip: '172.17.0.2', mac: '02:42:ac:11:00:02', adapter: 'docker0' },
    ]);
  });
  it('reads IPv6 neighbours', () => {
    const text = [
      'fe80::200:5eff:fe00:5301 dev eth0 lladdr 00:00:5e:00:53:01 router REACHABLE',
      '2001:db8::20 dev eth0 lladdr 00:00:5e:00:53:14 STALE',
      '2001:db8::21 dev eth0 FAILED',
      '2001:db8::22 dev eth0 lladdr 00:00:5e:00:53:16 FAILED',
      '2001:db8::23 dev eth0 INCOMPLETE',
      'ff02::fb dev eth0 lladdr 33:33:00:00:00:fb NOARP',
    ].join('\n');
    expect(parseLinuxNeighbours(text)).toEqual([
      { ip: 'fe80::200:5eff:fe00:5301', mac: '00:00:5e:00:53:01', adapter: 'eth0' },
      { ip: '2001:db8::20', mac: '00:00:5e:00:53:14', adapter: 'eth0' },
    ]);
  });
  it('reads how long ago each neighbour last answered, and leaves out those who no longer do', () => {
    const text = [
      '10.20.0.5 dev eth0 lladdr 00:00:5e:00:53:05  ref 1 used 9/7/8probes 0 REACHABLE ', // as newer systems write it
      '10.20.0.6 dev eth0 lladdr 00:00:5e:00:53:06 ref 1 used 1/63/1 probes 0 DELAY', // and older ones
      '10.20.0.7 dev eth0  used 7/67/3probes 6 FAILED ',
      '10.20.0.8 dev eth0  ref 1 used 1/61/1probes 4 INCOMPLETE ',
      '10.20.0.5 dev wlan0 lladdr 00:00:5e:00:53:05  used 400/350/300probes 1 STALE ', // the same one through another adapter
      '10.20.0.9 dev eth0 lladdr 00:00:5e:00:53:09 router  used 1420/1415/1400probes 1 STALE ',
      '10.20.0.10 dev eth0 lladdr 00:00:5e:00:53:0a REACHABLE', // no times at all
    ].join('\n');
    expect([...parseLinuxHeard(text)]).toEqual([['10.20.0.5', 8000], ['10.20.0.6', 64_000], ['10.20.0.9', 1_416_000]]);
    expect(['', 'x'.repeat(10_000), 'Command line is not complete. Try option "help"'].map((x) => parseLinuxHeard(x).size)).toEqual([0, 0, 0]);
  });
  it('finds the way out, best route first', () => {
    const table = [
      'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT                                                       ',
      'wlan0\t00000000\t0100140A\t0003\t0\t0\t600\t00000000\t0\t0\t0                                                                               ',
      'eth0\t00000000\tFE00140A\t0003\t0\t0\t100\t00000000\t0\t0\t0                                                                               ',
      'tun0\t00000000\t00000000\t0001\t0\t0\t50\t00000000\t0\t0\t0', // a default route with no router behind it
      'eth0\t0000140A\t00000000\t0001\t0\t0\t100\t00FFFFFF\t0\t0\t0                                                                               ',
      'eth0\t00001E0A\t0100140A\t0003\t0\t0\t100\t00FFFFFF\t0\t0\t0', // the way to one other network
    ].join('\n');
    expect(parseLinuxRoutes(table)).toEqual([
      { ip: '10.20.0.254', adapter: 'eth0', local: '', metric: 100 },
      { ip: '10.20.0.1', adapter: 'wlan0', local: '', metric: 600 },
    ]);
    expect(parseLinuxRoutes(table.replace('0100140A', '0A140001'), false)[1].ip).toBe('10.20.0.1'); // big-endian computers
    expect(parseLinuxRoutes('')).toEqual([]);
  });
});

describe('macOS', () => {
  it('reads the ARP table with its short numbers and half-finished entries', () => {
    const text = [
      '? (10.20.0.1) at 0:0:5e:0:53:1 on en0 ifscope [ethernet]',
      '? (10.20.0.9) at (incomplete) on en0 ifscope [ethernet]',
      '? (10.20.0.57) at 0:0:5e:0:53:39 on en0 ifscope permanent [ethernet]',
      '? (10.20.0.255) at ff:ff:ff:ff:ff:ff on en0 ifscope [ethernet]',
      'sbc-nas.lan (10.20.0.11) at 0:0:5e:0:53:b on en7 ifscope [ethernet]',
      '? (224.0.0.251) at 1:0:5e:0:0:fb on en0 ifscope permanent [ethernet]',
    ].join('\n');
    expect(parseMacArp(text)).toEqual([
      { ip: '10.20.0.1', mac: '00:00:5e:00:53:01', adapter: 'en0' },
      { ip: '10.20.0.57', mac: '00:00:5e:00:53:39', adapter: 'en0' },
      { ip: '10.20.0.11', mac: '00:00:5e:00:53:0b', adapter: 'en7' },
    ]);
  });
  it('finds the way out from either command', () => {
    const table = (rows: string[]): string => ['Routing tables', '', 'Internet:', 'Destination        Gateway            Flags               Netif Expire', ...rows].join('\n');
    expect(parseMacRoutes(table([
      'default            10.20.0.1          UGScg                 en0       ',
      'default            10.20.0.1          UGScIg                en1       ',
      'default            link#20            UCSIg               utun4       ',
      '10.20/24           link#11            UCS                   en0      !',
      '127                127.0.0.1          UCS                   lo0       ',
    ]))).toEqual([{ ip: '10.20.0.1', adapter: 'en0', local: '', metric: 0 }, { ip: '10.20.0.1', adapter: 'en1', local: '', metric: 1 }]);
    // Older versions had two more columns.
    expect(parseMacRoutes('default            10.20.0.1          UGSc           95        0     en0\n')).toEqual([{ ip: '10.20.0.1', adapter: 'en0', local: '', metric: 0 }]);
    expect(parseMacRouteGet('   route to: default\ndestination: default\n       mask: default\n    gateway: 10.20.0.1\n  interface: en0\n      flags: <UP,GATEWAY,DONE,STATIC,PRCLONING,GLOBAL>\n'))
      .toEqual([{ ip: '10.20.0.1', adapter: 'en0', local: '', metric: 0 }]);
    expect(parseMacRouteGet('route: writing to routing socket: not in table')).toEqual([]);
  });
});

const ENGLISH_ARP = `
Interface: 10.20.0.57 --- 0xb
  Internet Address      Physical Address      Type
  10.20.0.1             00-00-5e-00-53-01     dynamic   
  10.20.0.11            00-00-5E-00-53-0B     dynamic   
  10.20.0.99            00-00-00-00-00-00     invalid   
  10.20.0.255           ff-ff-ff-ff-ff-ff     static    
  224.0.0.22            01-00-5e-00-00-16     static    
  239.255.255.250       01-00-5e-7f-ff-fa     static    

Interface: 172.20.0.1 --- 0x2a
  Internet Address      Physical Address      Type
  172.20.0.9            00-15-5d-00-53-09     dynamic   
`.replaceAll('\n', '\r\n');
const EXPECTED_ARP = [
  { ip: '10.20.0.1', mac: '00:00:5e:00:53:01', adapter: '10.20.0.57' },
  { ip: '10.20.0.11', mac: '00:00:5e:00:53:0b', adapter: '10.20.0.57' },
  { ip: '172.20.0.9', mac: '00:15:5d:00:53:09', adapter: '172.20.0.1' },
];

describe('Windows, in any language', () => {
  it('reads the ARP table by its shape', () => {
    const german = ENGLISH_ARP.replaceAll('Interface:', 'Schnittstelle:').replaceAll('Internet Address      Physical Address      Type', 'Internetadresse       Physische Adresse     Typ').replaceAll('dynamic ', 'dynamisch').replaceAll('static ', 'statisch');
    const french = ENGLISH_ARP.replaceAll('Interface:', 'Interface\u00a0:').replaceAll('Internet Address      Physical Address      Type', 'Adresse Internet      Adresse physique      Type').replaceAll('dynamic ', 'dynamique').replaceAll('static ', 'statique');
    for (const text of [ENGLISH_ARP, german, french]) expect(parseWindowsArp(text)).toEqual(EXPECTED_ARP);
    expect(parseWindowsArp('Es wurden keine ARP-Einträge gefunden.\r\n')).toEqual([]);
  });

  const english = `
===========================================================================
Interface List
 11...00 00 5e 00 53 39 ......Example Ethernet Adapter
  1...........................Software Loopback Interface 1
===========================================================================

IPv4 Route Table
===========================================================================
Active Routes:
Network Destination        Netmask          Gateway       Interface  Metric
          0.0.0.0          0.0.0.0        10.20.0.1      10.20.0.57     25
          0.0.0.0          0.0.0.0      172.20.0.254     172.20.0.1    281
        10.20.0.0    255.255.255.0         On-link       10.20.0.57    281
       10.20.0.57  255.255.255.255         On-link       10.20.0.57    281
        10.30.0.0    255.255.255.0        10.20.0.1      10.20.0.57     26
        224.0.0.0        240.0.0.0         On-link        127.0.0.1    331
===========================================================================
Persistent Routes:
  Network Address          Netmask  Gateway Address  Metric
          0.0.0.0          0.0.0.0        10.20.0.1  Default 
===========================================================================
`.replaceAll('\n', '\r\n');
  it('finds the way out, once for each adapter', () => {
    const german = english.replace('Active Routes:', 'Aktive Routen:').replace('Network Destination        Netmask          Gateway       Interface  Metric', '     Netzwerkziel    Netzwerkmaske          Gateway    Schnittstelle Metrik')
      .replaceAll('On-link', 'Auf Verbindung').replace('Persistent Routes:', 'Ständige Routen:').replace('Default ', 'Standard');
    const french = english.replace('Active Routes:', 'Itinéraires actifs\u00a0:').replace('Network Destination        Netmask          Gateway       Interface  Metric', 'Destination réseau    Masque réseau  Adr. passerelle   Adr. interface Métrique')
      .replace('Persistent Routes:', 'Itinéraires persistants\u00a0:').replace('Default ', 'Par défaut');
    for (const text of [english, german, french]) {
      expect(parseWindowsRoutes(text)).toEqual([
        { ip: '10.20.0.1', adapter: '', local: '10.20.0.57', metric: 25 },
        { ip: '172.20.0.254', adapter: '', local: '172.20.0.1', metric: 281 },
      ]);
    }
  });
});

describe('nonsense', () => {
  it('never throws and never invents an entry', () => {
    const junk = ['', '\0\0\0', 'x'.repeat(10_000), '10.20.0.1', '? () at on', '999.1.1.1 0x1 0x2 00:00:5e:00:53:01 * eth0', '\n'.repeat(500)];
    for (const text of junk) for (const read of [parseLinuxArp, parseLinuxNeighbours, parseMacArp, parseWindowsArp, parseLinuxRoutes, parseMacRoutes, parseMacRouteGet, parseWindowsRoutes]) expect(read(text)).toEqual([]);
  });
});
