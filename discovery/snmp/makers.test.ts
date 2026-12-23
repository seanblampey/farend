import { describe, expect, it } from 'vitest';
import { fromWords, makerOf, makesNetworkGear } from './makers.ts';

const NET_SNMP = '1.3.6.1.4.1.8072.3.2.10';

// How real devices describe themselves (sysDescr), from makers' manuals and public collections of examples.
describe('who made it, what it is and what it runs', () => {
  it.each([
    ['1.3.6.1.4.1.9.1.1208', 'Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(2)E7, RELEASE SOFTWARE (fc3)', 'Cisco', 'C2960X', '15.2(2)E7'],
    ['1.3.6.1.4.1.9.1.2494', 'Cisco IOS Software [Everest], Catalyst L3 Switch Software (CAT9K_IOSXE), Version 16.6.4a, RELEASE SOFTWARE (fc1)', 'Cisco', 'Catalyst L3 Switch', '16.6.4a'],
    ['1.3.6.1.4.1.9.12.3.1.3.1084', 'Cisco NX-OS(tm) n5000, Software (n5000-uk9), Version 7.0(2)N1(1), RELEASE SOFTWARE Copyright (c) 2002-2012', 'Cisco', 'n5000', '7.0(2)N1(1)'],
    ['1.3.6.1.4.1.9.1.1902', 'Cisco Adaptive Security Appliance Version 9.8(4)', 'Cisco', 'Adaptive Security Appliance', '9.8(4)'],
    ['1.3.6.1.4.1.11.2.3.7.11.156', 'HP J9772A 2530-48G-PoEP Switch, revision YA.16.02.0012, ROM YA.15.20 (/ws/swbuildm/rel)', 'HP', 'J9772A 2530-48G-PoEP', 'YA.16.02.0012'],
    ['1.3.6.1.4.1.11.2.3.7.11.107', 'ProCurve J9019B Switch 2510B-24, revision Q.11.57, ROM Q.10.02 (/sw/code/build/harp(harp))', 'HP', 'J9019B Switch 2510B-24', 'Q.11.57'],
    ['1.3.6.1.4.1.47196.4.1.1.1.212', 'Aruba JL658A  FL.10.06.0110', 'Aruba', 'JL658A', 'FL.10.06.0110'],
    ['1.3.6.1.4.1.2636.1.1.1.2.132', 'Juniper Networks, Inc. ex2300-24p Ethernet Switch, kernel JUNOS 18.2R3-S2.9, Build date: 2019-10-22', 'Juniper', 'ex2300-24p', '18.2R3-S2.9'],
    ['1.3.6.1.4.1.14988.1', 'RouterOS CRS328-24P-4S+', 'MikroTik', 'CRS328-24P-4S+', ''],
    ['1.3.6.1.4.1.4413', 'US-24-250W, 4.3.20.11298, Linux 3.6.5', 'Ubiquiti', 'US-24-250W', '4.3.20.11298'],
    ['1.3.6.1.4.1.4413', 'EdgeSwitch 24-Port 250W, 1.8.2.5319028, Linux 3.6.5-f4a26ed5', 'Ubiquiti', 'EdgeSwitch 24-Port 250W', '1.8.2.5319028'],
    ['1.3.6.1.4.1.41112.1.5', 'EdgeOS v2.0.9-hotfix.2.5402463.210511.1317', 'Ubiquiti', 'EdgeOS', '2.0.9-hotfix.2.5402463.210511.1317'],
    [NET_SNMP, 'UAP-AC-Pro-Gen2 4.3.20.11298', 'Ubiquiti', 'UAP-AC-Pro-Gen2', '4.3.20.11298'],
    ['1.3.6.1.4.1.4526.100.4.35', 'GS724Tv4 ProSafe 24-port Gigabit Ethernet Smart Switch, 6.3.1.4, B1.0.0.4', 'Netgear', 'GS724Tv4', '6.3.1.4'],
    ['1.3.6.1.4.1.4526.100.1.34', 'M4300-28G ProSAFE 24-port 1G and 2-port 10GBASE-T and 2-port 10G SFP+, 12.0.7.15, B1.0.0.10', 'Netgear', 'M4300-28G', '12.0.7.15'],
    ['1.3.6.1.4.1.674.10895.3060', 'Dell Networking N2048P, 6.3.3.10, Linux 3.6.5-601bd1c6', 'Dell', 'N2048P', '6.3.3.10'],
    ['1.3.6.1.4.1.674.10895.3105', 'Dell EMC Networking N3248TE-ON, 6.6.3.11, Linux 4.14.138', 'Dell', 'N3248TE-ON', '6.6.3.11'],
    ['1.3.6.1.4.1.674.10895.3024', 'PowerConnect 5548P, 4.1.0.19, VxWorks 6.6', 'Dell', 'PowerConnect 5548P', '4.1.0.19'],
    ['1.3.6.1.4.1.1916.2.219', 'ExtremeXOS (X440G2-24p-10G4) version 22.5.1.7 22.5.1.7-patch1-5 by release-manager on Thu Jul 26 2018', 'Extreme Networks', 'X440G2-24p-10G4', '22.5.1.7'],
    ['1.3.6.1.4.1.171.10.153.5.1', 'DGS-1210-28 Gigabit Ethernet Switch', 'D-Link', 'DGS-1210-28 Gigabit Ethernet Switch', ''],
    ['1.3.6.1.4.1.368.4.1', ' ; AXIS M3045-V; Network Camera; 8.40.2; Nov 05 2018 14:15; 714; 1;', 'Axis', 'AXIS M3045-V', '8.40.2'],
    ['1.3.6.1.4.1.6876.4.1', 'VMware ESXi 6.7.0 build-14320388 VMware, Inc. x86_64', 'VMware', 'VMware ESXi', '6.7.0'],
    [NET_SNMP, 'Linux brew-server 5.4.0-66-generic #74-Ubuntu SMP Wed Jan 27 22:54:38 UTC 2021 x86_64', '', '', ''],
    ['1.3.6.1.4.1.311.1.1.3.1.2', 'Hardware: Intel64 Family 6 Model 63 Stepping 2 AT/AT COMPATIBLE - Software: Windows Version 6.3 (Build 14393 Multiprocessor Free)', 'Microsoft', '', ''],
  ])('%s, %s', (objectId, about, maker, model, firmware) => {
    expect({ maker: makerOf(objectId, about), ...fromWords(about) }).toEqual({ maker, model, firmware });
  });

  it('knows who makes network gear', () => {
    for (const [id, about] of [['1.3.6.1.4.1.9.1.1', ''], ['1.3.6.1.4.1.4413', 'Unbranded'], [NET_SNMP, 'U7-Pro 8.0.6.17038'], [NET_SNMP, 'OpenWrt 23.05'], ['', '8-port switch']]) expect(makesNetworkGear(id, about), `${id} ${about}`).toBe(true);
    for (const [id, about] of [[NET_SNMP, 'Linux brew-server 5.4.0'], ['1.3.6.1.4.1.6574.1', 'Linux storage 4.4.180'], ['1.3.6.1.4.1.2435.2.3.9.1', 'Brother NC-8300h'], ['', '']]) expect(makesNetworkGear(id, about), `${id} ${about}`).toBe(false);
  });
});
