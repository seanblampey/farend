// Company names as people say them: 'Ubiquiti', not 'Ubiquiti Networks Inc.'.
// Used when building the list of makers, and for what devices say about themselves.

/** What we call them, then how the name starts in the registry or on the device, ignoring capitals and punctuation. */
const KNOWN = `
3Com: 3com | ABB: abb | Acer: acer | Akuvox: akuvox | Alcatel-Lucent: alcatel lucent, alcatel | Allied Telesis: allied telesis, allied telesyn
Amazon: amazon, amazoncom, blink by amazon | Amcrest: amcrest | Aiphone: aiphone | APC: american power conversion, apc | Apple: apple | Arcadyan: arcadyan
Arista: arista | Arlo: arlo | Arris: arris | Aruba: aruba | ASRock: asrock | Asustor: asustor | ASUS: asustek, asus | Avaya: avaya | Avigilon: avigilon
AVM: avm | Axis: axis communications, axis | AzureWave: azurewave | Belkin: belkin | Bixolon: bixolon | Bosch: bosch, robert bosch | Bose: bose
Broadcom: broadcom | Brother: brother | Buffalo: buffalo | Cambium: cambium | Canon: canon inc, canon | Cisco Meraki: cisco meraki, meraki
Linksys: cisco linksys, linksys, the linksys | Cisco: cisco | Clover: clover network | CommScope: commscope | Crestron: crestron
CyberPower: cyber power, cyberpower | D-Link: d link, dlink | Dahua: zhejiang dahua, dahua | Dell: dell | Denon and Marantz: d m holdings
Digi: digi international | DJI: sz dji, dji | DrayTek: draytek | Dyson: dyson | Eaton: eaton | ecobee: ecobee | Edgecore: edgecore, edge core | Eero: eero
Elgato: elgato | EnGenius: engenius | Enphase: enphase | Epson: seiko epson, epson | Espressif: espressif | Extreme Networks: extreme networks
Ezviz: hangzhou ezviz, ezviz | Fanvil: fanvil | FiberHome: fiberhome, wuhan fiberhome | Fortinet: fortinet | Foscam: shenzhen foscam, foscam
Foxconn: hon hai, foxconn | Fronius: fronius | Fujitsu: fujitsu | Gallagher: gallagher | Garmin: garmin | Gigabyte: giga byte, gigabyte
Google Nest: nest labs, google nest | Google: google | Grandstream: grandstream | H3C: new h3c, hangzhou h3c, h3c | Hanwha: hanwha, samsung techwin
Harman: harman | Hikvision: hangzhou hikvision, hikvision, prama hikvision | Hisense: hisense, qingdao hisense | Honeywell: honeywell | Honor: honor device
HPE: hewlett packard enterprise, hpe, procurve | HP: hp, hewlett packard | HTC: htc | Huawei: huawei | IBM: ibm, international business machines
Ingenico: ingenico | Intel: intel | iRobot: irobot | Juniper Mist: mist systems | Juniper: juniper | Konica Minolta: konica minolta | Kyocera: kyocera
Lantronix: lantronix | Lenovo: lenovo | Lexmark: lexmark | LG: lg | LIFX: lifx, lifi labs | Lite-On: liteon, lite on | Lutron: lutron | Mellanox: mellanox
Mercusys: mercusys | Microsoft: microsoft | MikroTik: mikrotik, mikrotikls, routerboard, routerboardcom | Milesight: xiamen milesight, milesight
Mitsubishi Electric: mitsubishi electric | Mobotix: mobotix | Motorola: motorola | Moxa: moxa | MSI: micro star | Murata: murata | Nanoleaf: nanoleaf
Netatmo: netatmo | Netgate: netgate, rubicon communications | Netgear: netgear | Netonix: netonix | Nintendo: nintendo | Nokia: nokia
Nortel: nortel | NVIDIA: nvidia | OnePlus: oneplus | OPPO: guangdong oppo, oppo | Palo Alto Networks: palo alto | Panasonic: panasonic, matsushita
PAX: pax computer, pax technology | Paxton: paxton | PC Engines: pc engines | Pelco: pelco | Peplink: peplink, pepwave, pismo labs | Philips Hue: philips lighting, signify, philips hue
Philips: philips, koninklijke philips | Poly: polycom, plantronics, poly | Proxmox: proxmox | QNAP: qnap | Qualcomm: qualcomm | Quectel: quectel
Raritan: raritan | Raspberry Pi: raspberry pi | Realtek: realtek | Reolink: shenzhen reolink, reolink | Ricoh: ricoh | Ring: ring llc, ring
Roborock: beijing roborock, roborock | Roku: roku | Ruckus: ruckus | Ruijie: ruijie | Sagemcom: sagemcom | Samsung: samsung | Schneider Electric: schneider electric
Seagate: seagate | Sercomm: sercomm | Sharp: sharp | Shelly: shelly, allterco | Siemens: siemens | Silicon Labs: silicon laboratories
Sky: sky uk | SMA: sma solar | Snom: snom | SolarEdge: solaredge | SonicWall: sonicwall | Sonos: sonos | Sony: sony | Sophos: sophos
Star Micronics: star micronics | Sungrow: sungrow | Supermicro: super micro, supermicro | Suprema: suprema | Synology: synology | TCL: tcl, shenzhen tcl
Teltonika: teltonika, uab teltonika | Tenda: tenda, shenzhen tenda, shen zhen tenda | Tesla: tesla | Texas Instruments: texas instruments
Toshiba: toshiba | TP-Link: tp link, tplink | TrueNAS: ixsystems | Tuya: tuya, hangzhou tuya | Ubiquiti: ubiquiti, ubnt | Uniview: zhejiang uniview, uniview
Vantiva: vantiva | Verifone: verifone | Verkada: verkada | Vertiv: vertiv, liebert, emerson network power | VirtualBox: pcs systemtechnik | Vivotek: vivotek
vivo: vivo mobile | Vizio: vizio | VMware: vmware | WatchGuard: watchguard | Western Digital: western digital, wd | Withings: withings | Wyze: wyze
Xen: xensource | Xerox: xerox | Xiaomi: xiaomi, beijing xiaomi | Yealink: yealink | Yeastar: xiamen yeastar, yeastar | Zebra: zebra | ZTE: zte | Zyxel: zyxel
2N: 2n telekomunikace, 2n
`;

const known = new Map<string, [start: string, name: string][]>();
for (const item of KNOWN.split(/[|\n]/)) {
  const [name, starts] = item.split(':').map((s) => s.trim());
  for (const start of starts?.split(', ') ?? []) {
    const first = start.split(' ')[0];
    known.set(first, [...(known.get(first) ?? []), [start, name] as [string, string]].sort((a, b) => b[0].length - a[0].length));
  }
}

/** Endings that only matter to lawyers, in the many ways the registry spells them. A row of dots is tried once, not again from each dot. */
const LEGAL = /(?<![\s,.;&(])[\s,.;&(]+(inc|incorp(orat(ed|ion))?|corp(orat(e|ion))?|co|comp(any)?|ltda?|lt|limited|llc|l\.l\.c|gmbh|mbh|ag|se|sau?|s\.a|sas|s\.a\.s|srl|s\.r\.l|spa|s\.p\.a|bv|b\.v|nv|n\.v|ab|as|a\/s|aps|oyj?|kgaa|kg|k\.k|kk|plc|pty|pte|sdn|bhd|pvt|private|llp|lp|s\.?l|sp\.?\s?z\.?\s?o\.?\s?o|d\.?o\.?o|s\.?r\.?o|a\.s|kft|zrt|jsc|ooo|joint stock|int'?l|cie|,|&)\.?\)?$/i;
const CITY = /^(shen ?zhen|hangzhou|zhejiang|guangdong|guangzhou|beijing|shanghai|dongguan|sichuan|chengdu|xiamen|nanjing|suzhou|wuhan|qingdao|fujian|fuzhou|hunan|jiangsu|chongqing|taicang|tianjin|ningbo|hui ?zhou|zhuhai|anhui|hefei|wuxi)( city)?\s+(?!(electronics?|electric|technolog|information|digital|industr|intelligent|software|telecom|network|university|institute|international|mobile|communication|and|bell|&)\b)/i;

const loud = (word: string): boolean => word.length > 3 && /^[A-Z][A-Z'’&-]+$/.test(word);

export function tidyMaker(raw: string): string {
  const text = raw.normalize('NFKC').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
  const simple = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const match = known.get(simple.split(' ')[0])?.find(([start]) => simple === start || simple.startsWith(`${start} `));
  if (match) return match[1];

  let name = text.replace(/\s*\([^()]*\)\s*/g, ' ').trim() || text; // '(Suzhou)', '(Thailand)'
  name = name.replace(/,(?=\S)/g, ', ');
  for (let before = ''; before !== name;) { before = name; name = name.replace(LEGAL, '').trim() || before; }
  name = name.replace(CITY, '').replace(/[\s,.;&-]+$/, '') || text;
  // Whole names in capitals are a registry habit, not a brand. Short words stay, because those usually are ('IBM', 'NEC').
  if (!/[a-z]/.test(name)) name = name.split(' ').map((w) => (loud(w) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
  return name.slice(0, 60).trim();
}
