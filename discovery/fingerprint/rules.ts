// What gives each kind of device away. To teach Farend something new, add it to the kind it belongs to.
//
// How much each clue is worth: 1 is a nudge, 3 to 5 is a good sign, 8 means it as good as says so itself.
// Below 3 altogether Farend says it doesn't know, which beats a wrong guess. So a maker that people know for one kind of
// thing gets 3 or more, and a maker of several gets 2: something else has to settle it.
import type { DeviceKind } from '../../shared/schema.ts';

export type KindRules = {
  /** Who made it, how much that is worth, and what they are known for: 'Made by Axis, who make cameras'. */
  makers?: [RegExp, number, string][];
  /** What it says it offers, in the words of the protocol, and the reason in ours. */
  offers?: [RegExp, number, string][];
  /** A maker's own model numbers. They clash between makers, so they only count when the maker fits or is unknown. */
  models?: [maker: RegExp, model: RegExp, points: number][];
  /** Product names, wherever they turn up: model, name, web page title or greeting. */
  words?: [RegExp, number][];
  /** Ordinary words. They only count in a name or model, where somebody chose them. */
  names?: [RegExp, number][];
  /** Doors that are open. */
  doors?: [number, number, string][];
};

const mdns = (types: string): RegExp => new RegExp(`^mdns:_(${types})\\._(tcp|udp)$`);
const upnp = (types: string): RegExp => new RegExp(`^upnp:(${types})$`);
const wsd = (types: string): RegExp => new RegExp(`^wsd:(${types})$`);
const hap = (types: string): RegExp => new RegExp(`^hap:(${types})$`);

export const RULES: Partial<Record<DeviceKind, KindRules>> = {
  /* ------------------------------------------------------------ the network itself */
  modem: {
    words: [[/\b(cable modem|optical network|network terminat\w+|gpon|surfboard|SB[68]\d{3}|nbn (box|ntd))\b/i, 8]],
    names: [[/\b(modem|ONT|NTD)\b/i, 5]],
  },

  router: {
    makers: [
      [/^(DrayTek|Peplink|Teltonika)$/, 5, 'routers'], [/^Eero$/, 4, 'home Wi-Fi routers'], [/^MikroTik$/, 2, 'routers and switches'], [/^(AVM|Mercusys|Tenda)$/, 2, 'home Wi-Fi routers, among other things'],
      [/^(Hitron.*|Calix|2Wire|Compal Broadband.*|MitraStar.*)$/, 3, 'internet boxes'], [/^(Sagemcom|Arris|Vantiva|Technicolor.*|Arcadyan|Sercomm|Humax|ZTE|FiberHome|Adtran|Askey.*|Actiontec.*|Freebox)$/, 2, 'internet boxes, among other things'],
    ],
    offers: [[upnp('internetgatewaydevice|wanconnectiondevice|wanipconnection'), 6, 'It says it is a way out to the internet'], [hap('33'), 6, 'It says it is a router']],
    models: [
      [/^Ubiquiti$/, /^(UDM|UDR7?|UCG|UXG|USG|UX7?|UDW|EFG)\b|dream (machine|router|wall)|gateway (lite|pro|max|ultra)|cloud gateway|^(EdgeRouter|ER)\b/i, 9],
      [/^MikroTik$/, /^(CCR|RB\d|hEX|hAP|L009|Chateau|LtAP)/i, 8], [/^Cisco/, /\b((ISR|ASR)[ -]?\d{3,4}|RV[13]\d\d\w?|C8[235]\d\d|Z[134]C?)\b/, 8],
      [/^Netgear$/, /\b(R[678]\d{3}\w?|RAX\w+|RBR\w+|WNDR\w+|LAX\w+|MR\d{4})\b|nighthawk|orbi/i, 7], [/^TP-Link$/, /\barcher|\bTL-(WR|WDR|MR|ER|R)\w+|\bER\d{3,4}\b|\bdeco\b/i, 7],
      [/^D-Link$/, /\b(DIR|DSR|DSL)-\w+/, 7], [/^ASUS$/, /\b(RT|GT|TUF)-\w+|zenwifi/i, 7], [/^Synology$/, /^(RT|MR|WRX)\d{4}/, 9], [/^Teltonika$/, /^(RUT|TRB)/, 7],
      [/^QNAP$/, /\bQ(Hora|Miro)/i, 9], [/^Grandstream$/, /\bGWN70\d\d/, 9],
    ],
    words: [[/\b(edgeos|edgerouter|vyos|openwrt|dd-wrt|luci|routeros|fritz!?box|vigor ?\d+|airstation|time capsule|airport extreme|speedport|livebox|bbox|connect box|(home|smart|super) ?hub|google wifi|nest wifi|pepwave)\b/i, 7]],
    names: [[/\brouter\b/i, 6], [/(^|[-_. ])(gw|gateway)\d*([-_. ]|$)/i, 4]],
    doors: [[8291, 3, 'It is set up with MikroTik’s own app']],
  },

  firewall: {
    makers: [[/^(Palo Alto Networks|Netgate|Stormshield|Check Point.*)$/, 7, 'firewalls'], [/^(Fortinet|SonicWall|WatchGuard|Sophos|Barracuda Networks|Protectli.*)$/, 2, 'firewalls, among other things']],
    models: [[/^Fortinet$/, /^(FGT|FWF|FG)\d\w{2,13}$/, 9], [/^Cisco/, /^MX\d{2,3}\b|\b(ASA ?55\d\d|FPR-?\d{4}|firepower)\b/i, 9], [/^Zyxel$/, /\b(usg|zywall|ATP\d+|VPN\d{2,4})\b/i, 9]],
    words: [[/\b(forti(gate|wifi)|pfsense|opnsense|sonicwall|firebox|fireware|pan-os|globalprotect|ipfire|sophos (xgs?|utm|firewall)|untangle|cyberoam|stormshield|zywall)\b/i, 9]],
    names: [[/\bfire ?wall\b|(^|[-_.])fw\d*([-_.]|$)/i, 6]],
  },

  switch: {
    makers: [[/^(Netonix|Arista|Brocade.*|Allied Telesis)$/, 4, 'network switches'], [/^(Edgecore|Extreme Networks|Mellanox|Ruijie|H3C)$/, 2, 'network switches, among other things'], [/^(Juniper|Cisco|HPE|Aruba|Cisco Meraki)$/, 1, 'network equipment']],
    models: [
      [/^Ubiquiti$/, /^(USW|USL|USM(INI|PM)?|USPM|US-?(8|16|24|48)|USXG|USAGG|USF|ECS|ES-?(8|16|24|48)|S216150|S224|S248)|edgeswitch/i, 9], [/^MikroTik$/, /^(CRS|CSS)\d/, 9],
      [/^Cisco/, /\b(WS-C\d|C9[2-6]\d\d|catalyst \d|CBS\d{3}|S[GF][2-5]\d{2}|N[3579]K|nexus \d|IE-\d{4})|^MS\d{3}/i, 8], [/^(HP|HPE|Aruba)$/, /\b(procurve|officeconnect|2530|2540|29[2-3]0\w?|[1356][4-8]\d0\w?-|CX ?[468]\d{3})|switch \d{4}/i, 8],
      [/^Netgear$/, /\b(GS[1-9]\d{2}|JGS\d{3}|GSM\d{4}|XS\d{3}|M4[1-3]\d\d|FS\d{3}|MS\d{3}|GC\d{3}|XSM\d+)\w*/, 9], [/^TP-Link$/, /\b(TL-S[GFXL]\d+\w*|T[123]\d{3}G|SG\d{4}|SX\d{4})|jetstream/i, 9],
      [/^D-Link$/, /\b(DGS|DES|DXS)-\w+/, 9], [/^Zyxel$/, /\b(X?GS|XS|XMG)\d{4}\w*/, 9], [/^Dell$/, /powerconnect|\b[NSX][1-6]\d{3}[A-Z]?-?(ON|P|T|F)?\b|networking/i, 8], [/^Juniper/, /\b(EX|QFX)\d{4}/, 9], [/^(Ruckus|Brocade.*)$/, /\bICX ?\d{4}/, 9], [/^Arista$/, /\bDCS-7/, 9],
      [/^QNAP$/, /\bQSW-/i, 9], [/^Grandstream$/, /\bGWN7[78]\d\d/, 9],
    ],
    words: [[/\b(forti ?switch|edgeswitch|vigorswitch|jetstream|powerconnect|cumulus linux|sonic switch)\b/i, 8]],
    names: [[/\b(managed|network|ethernet|gigabit|poe|core|access|main|office|packaging|rack) switch\b|(?<!(nintendo|smart|light) )\bswitch \d+\b|(^|[-_. ])sw\d*([-_. ]|$)|-(core|dist|access)-?sw/i, 6]],
  },

  'access-point': {
    makers: [[/^(Ruckus|Juniper Mist|Cambium|EnGenius)$/, 5, 'Wi-Fi access points'], [/^Ubiquiti$/, 1, 'network equipment']],
    offers: [[upnp('wlanaccesspointdevice'), 5, 'It says it is a Wi-Fi access point']],
    models: [
      [/^Ubiquiti$/, /^(UAP|U[5-7]([- A-Z]|$)|E7|UAL6|UALR6|UKULTRA|UWB|UAC|BZ2|nanoHD|FlexHD|UFLHD|UHDIW|AC[- ](lite|pro|mesh|LR|HD))/i, 9],
      [/^Ubiquiti$/, /\b(lite(beam|ap)|nano(station|beam|bridge)|(power|air)?beam|air(max|fiber|grid|cube)|rocket|bullet m|LTU|wave|AF-?\d|[LNPA]BE-|LAP-)/i, 7],
      [/^MikroTik$/, /^(cAP|wAP|SXT|LHG|mANT|Audience|Disc|Cube)/, 8], [/^Cisco/, /\b(AIR-|aironet|C91\d\d|CW91\d\d)|^(MR|CW)\d{2}/, 8], [/^(HP|HPE|Aruba)$/, /\b(I?AP-?\d{3}|instant on ap)/i, 8],
      [/^Netgear$/, /\b(WA[CX]\d{3}|EX\d{4}|RBS\w+)/, 8], [/^TP-Link$/, /\b(EAP\d{3}|RE\d{3}|CPE\d{3})/, 8], [/^Zyxel$/, /\b(NWA|WAX|WAC|NAP)\d+/, 8], [/^D-Link$/, /\b(DAP|DWL|DBA)-\w+/, 8], [/^Ruckus$/, /\b[RTH]\d{3}\b/, 5], [/^Grandstream$/, /\bGWN76\d\d/, 9],
    ],
    words: [[/\b(forti ?ap|zoneflex|airos|unifi ap|vigorap|sonicwave|aruba instant(?! on))\b/i, 8], [/\b(range extender|wi-?fi extender|repeater)\b/i, 6]],
    names: [[/\baccess point\b|(^|[-_. ])w?ap[-_]?\d*([-_. ]|$)/i, 7]],
  },


  /* ------------------------------------------------------------ machines in the rack */
  server: {
    makers: [[/^Supermicro$/, 5, 'servers'], [/^(QEMU|VMware|VirtualBox|Xen|Proxmox)$/, 4, 'virtual machines'], [/^HPE$/, 2, 'servers']],
    offers: [
      [/^netbios:domain-controller$/, 8, 'It looks after logins for Windows computers'], [mdns('home-assistant'), 6, 'It runs Home Assistant'], [mdns('plexmediasvr'), 2, 'It runs Plex'],
      [mdns('homebridge|nut'), 3, 'It looks after other devices'], [hap('program'), 5, 'It brings other devices into Apple Home'],
    ],
    models: [[/^Ubiquiti$/, /^(UCK|cloud ?key)/i, 8], [/^Grandstream$/, /\bUCM6\d{3}/, 9]],
    words: [
      [/\b(proxmox|pve|esxi|vcenter|xcp-ng|idrac\d*|integrated dell remote|ilo ?\d|integrated lights-out|megarac|supermicro bmc|bmc login|poweredge|proliant)\b/i, 8],
      [/\b(windows server|home ?assistant|pi-?hole|adguard|portainer|cockpit|webmin|plesk|kubernetes|jellyfin|nextcloud|freepbx|3cx|grafana)\b/i, 5],
    ],
    names: [[/\b(server|srv\d*|dc\d+|hypervisor)\b/i, 7], [/\bvm-?\d+\b/i, 4]],
    doors: [[8006, 6, 'It runs Proxmox, which hosts virtual machines'], [8123, 5, 'It runs Home Assistant'], [32_400, 2, 'It runs Plex'], [22, 1, 'It can be logged in to from afar']],
  },

  storage: {
    makers: [[/^(Synology|QNAP|Asustor|TrueNAS|Drobo.*)$/, 8, 'network storage'], [/^(Western Digital|Seagate)$/, 3, 'storage'], [/^Buffalo$/, 2, 'storage and Wi-Fi routers']],
    offers: [[mdns('qdiscover'), 8, 'It says it is QNAP storage'], [mdns('adisk'), 3, 'It keeps backups for Macs'], [mdns('smb|afpovertcp|nfs'), 1, 'It shares files']],
    models: [[/^Ubiquiti$/, /^UNAS/, 9], [/^Netgear$/, /ready ?nas|\bRN\d{3}/i, 9], [/^D-Link$/, /\bDNS-\d/, 8], [/^Zyxel$/, /\bNAS\d{3}/, 9]],
    words: [
      [/\b(disk ?station|rack ?station|synology nas|turbo ?nas|truenas|freenas|unraid|openmediavault|my ?cloud|terastation|linkstation|drobo|powervault)\b/i, 8],
      [/^(?!(account|admin|home|user)\/)[\w-]{1,63}\/Login$/i, 8], // Unraid puts its own name in front. Nothing else it sends says Unraid
    ],
    names: [[/\b(nas\d*|storage)\b/i, 6]],
    doors: [[548, 2, 'It shares files with Macs'], [445, 1, 'It shares files']],
  },

  recorder: {
    offers: [[wsd('networkvideostorage|networkvideorecorder'), 8, 'It says it records cameras']],
    models: [[/^Ubiquiti$/, /^UNVR/, 9], [/^Hikvision$/, /\b(i?DS-(7[1-9]|8[156]|9[0-9])\d\d)/, 9], [/^Dahua$/, /\b(DHI-)?(NVR|XVR|HCVR|DVR)/i, 9], [/^Reolink$/, /\bRLN\d/, 9]],
    words: [[/\b(axis S[1-3]\d{3}|nvr\d*|dvr|xvr\d*|(network |digital )?video recorder|blue iris|frigate|milestone xprotect|exacqvision)\b/i, 9]],
    names: [[/\b(camera )?recorder\b/i, 8]],
  },

  ups: {
    makers: [[/^(APC|CyberPower|Riello.*)$/, 6, 'battery backups'], [/^(Eaton|Vertiv|Tripp Lite)$/, 2, 'battery backups and other power equipment']],
    models: [[/^(Eaton|Vertiv|Tripp Lite|Schneider Electric)$/, /\bUPS\b/, 8], [/^Eaton$/, /\b([59][PS]X|93PM|[59][EPS] \d{3,4}i?)\b/, 9]],
    words: [[/\b(smart-?ups|back-?ups|uninterrupt\w+|battery backup|network management card|powerware)\b/i, 8]],
    names: [[/(^|[-_. ])ups\d*([-_. ]|$)|\bSM[TXC]\d{3,4}|\bSRT\d{3,5}/i, 7]],
  },

  pdu: {
    makers: [[/^(Server Technology|Geist.*|Panduit)$/, 6, 'power strips for racks'], [/^Raritan$/, 2, 'power strips and remote consoles for racks']],
    models: [[/^APC$/, /\bAP(7[89]|8[69])\d\d/, 9], [/^Ubiquiti$/, /^USP-/, 9], [/^(Raritan|Eaton|Vertiv|Tripp Lite|Schneider Electric)$/, /\b([er]?PDU|PX[23])\b/, 9]],
    words: [[/\b((rack|switched|metered|smart)[- ]?pdu|power distribution unit|power ?strip)\b/i, 9]],
    names: [[/(^|[-_. ])pdu[-_]?\d*([-_. ]|$)/i, 8]],
  },


  /* ------------------------------------------------------------ things people use */
  camera: {
    makers: [
      [/^(Axis|Reolink|Vivotek|Mobotix|Hanwha|Foscam|Arlo|Pelco|Ezviz|FLIR.*|Arecont.*|Jooan.*)$/, 6, 'cameras'],
      [/^(Dahua|Hikvision|Uniview|Amcrest|Lorex.*|Swann.*)$/, 5, 'cameras and camera recorders'], [/^(Avigilon|Verkada|Milesight|Wyze|Ring)$/, 2, 'cameras, among other things'],
    ],
    offers: [
      [wsd('networkvideotransmitter'), 5, 'It speaks the language of security cameras (ONVIF)'], [mdns('axis-video|psia|cgi'), 7, 'It says it is a camera'], [upnp('digitalsecuritycamera|networkcamera'), 7, 'It says it is a camera'],
      [mdns('rtsp'), 3, 'It serves live video'], [hap('17|18'), 8, 'It tells Apple Home it is a camera'],
    ],
    models: [
      [/^Ubiquiti$/, /^(UVC|(UVC[- ])?G[3-6][- ]?(bullet|dome|pro|flex|instant|ptz|turret|doorbell|battery)|AI[- ](360|bullet|dome|dslr|key|lpr|pro|theta|turret))/i, 9], [/^Cisco/, /^MV\d{2}/, 9], [/^D-Link$/, /\bDCS-\w+/, 9],
      [/^Hikvision$/, /\bDS-2[A-Z]/, 9], [/^Dahua$/, /\b((DH-)?IPC-|SD\d|HAC-)/, 9], [/^TP-Link$/, /\b(tapo )?C\d{3}\b|vigi/i, 8], [/^Hanwha$/, /\b[QXPT]N[A-Z]-/, 9], [/^Bosch$/, /flexidome|autodome|dinion/i, 9],
    ],
    names: [[/\b((ip|network|security|web) ?cam(era)?|webcam|doorbell|camera)\b/i, 6], [/(^|[-_. ])cam-?\d*([-_. ]|$)/i, 6]],
    doors: [[554, 4, 'It serves live video']],
  },

  phone: {
    makers: [[/^(Yealink|Snom|Fanvil|Aastra.*|Gigaset.*|Mitel.*|Htek.*)$/, 6, 'desk phones'], [/^(Poly|Avaya)$/, 5, 'desk phones and conference phones'], [/^Grandstream$/, 2, 'desk phones, among other things']],
    offers: [[mdns('sips?'), 4, 'It takes calls']],
    models: [[/^Cisco/, /\b(CP-\d{4}|SPA[35]\d\d|IP Phone)/i, 9], [/^Yealink$/, /\b(T[2-5]\d|W[5-9]\d|CP9)\w*/, 4], [/^Ubiquiti$/, /^(UTP|UT-|UP-)|talk/i, 8]],
    words: [[/\b((ip|desk|conference|voip|sip|cisco) phone|deskphone|VVX ?\d+|soundpoint|soundstation|(GXP|GRP|GXV)\d{4}\w*|spectralink)\b/i, 8]],
    names: [[/\bfront desk phone\b|(^|[-_. ])(voip|sip)[-_]?\d*([-_. ]|$)/i, 6]],
    doors: [[5060, 4, 'It takes calls']],
  },

  printer: {
    makers: [
      [/^(Brother|Lexmark|Kyocera|Ricoh|Xerox|Konica Minolta|OKI.*|Oki.*|Riso.*|Pantum.*)$/, 5, 'printers'], [/^(Star Micronics|Bixolon|SATO.*|Citizen Systems.*|TSC.*|Dymo.*)$/, 5, 'label and receipt printers'],
      [/^HP$/, 2, 'printers and computers'], [/^Epson$/, 2, 'printers and projectors'], [/^Canon$/, 2, 'printers and cameras'], [/^Zebra$/, 2, 'label printers and handheld scanners'],
    ],
    offers: [
      [mdns('ipps?|printer|pdl-datastream'), 5, 'It offers printing'], [mdns('scanner|uscans?'), 3, 'It offers scanning'], [upnp('printer|printbasic|printenhanced'), 6, 'It offers printing'],
      [wsd('printdevicetype|printer|printerservicetype'), 7, 'It tells Windows it is a printer'], [wsd('scandevicetype|scannerservicetype'), 4, 'It offers scanning'],
    ],
    models: [[/^Brother$/, /\b(HL|MFC|DCP|QL|TD|PT)-?\w*\d{3}/, 6], [/^Epson$/, /\b(WF|ET|XP|SC|TM|AL|L)-?\w?\d{3}/, 6], [/^Zebra$/, /\b(ZT|ZD|GK|GX|ZQ|QLn)\d|ZTC/, 6]],
    words: [
      [/\b((color ?|laser|office|desk|page)jet|designjet|pagewide|photosmart|ecotank|workforce|pixma|imageclass|i-?sensys|image(runner|prograf)|ecosys|taskalfa|bizhub|aficio|workcentre|versalink|altalink|remote ui|epsonnet|web image monitor|command center rx|centreware|laserwriter)\b/i, 8],
    ],
    names: [[/\b(printer|copier|mfp|label ?writer)\b/i, 6]],
    doors: [[9100, 4, 'It takes print jobs'], [515, 3, 'It takes print jobs the old way'], [631, 2, 'It takes print jobs']],
  },

  computer: {
    makers: [[/^(Dell|Lenovo|Acer|ASRock|Gigabyte|MSI|Fujitsu|Elitegroup.*|Biostar.*|Shuttle.*)$/, 3, 'computers'], [/^(HP|ASUS|Microsoft|Intel)$/, 2, 'computers and parts for them'], [/^Raspberry Pi$/, 4, 'small computers']],
    offers: [
      [wsd('computer'), 6, 'It says it is a Windows computer'], [/^netbios:computer$/, 2, 'It answers the way Windows computers do'], [mdns('rfb'), 3, 'Its screen can be shared'],
      [mdns('workstation|udisks-ssh'), 2, 'It says it is a computer'], [mdns('nvstream'), 4, 'It can stream games'], [mdns('dosvc'), 3, 'It shares Windows updates'],
    ],
    words: [[/\b(imac|mac ?mini|mac ?pro|mac ?studio|optiplex|thinkcentre|thinkstation|prodesk|elitedesk|vostro|inspiron)\b/i, 6]],
    names: [[/^(DESKTOP|WIN)-[A-Z0-9]{6,}/i, 5], [/(^|[-_. ])(pc|nuc)[-_]?\d*([-_. ]|$)|\b(computer|desktop|workstation)\b/i, 5], [/^Mac \(/, 6]],
    doors: [[3389, 4, 'It accepts remote desktop'], [5900, 2, 'Its screen can be shared'], [445, 1, 'It shares files']],
  },

  laptop: {
    makers: [[/^(LCFC.*|Dynabook.*|Framework.*)$/, 5, 'laptops']],
    words: [[/\b(macbook|thinkpad|elitebook|probook|zbook|zenbook|vivobook|ideapad|surface (laptop|pro|book|go)|chromebook|lifebook|travelmate)/i, 8]],
    names: [[/\b(laptop|notebook|latitude|xps)\b/i, 8]],
  },

  mobile: {
    makers: [[/^(OPPO|vivo|OnePlus|Honor|Realme.*|Tecno (Mobile|Technology)|Infinix.*|Itel.*|HMD.*|TCT.*|Fairphone.*|BlackBerry.*|RIM)$/, 5, 'phones'], [/^(Motorola|HTC|Xiaomi|Huawei)$/, 2, 'phones, among other things'], [/^Samsung$/, 1, 'phones and TVs']],
    offers: [[mdns('apple-mobdev2?|remotepairing'), 4, 'It pairs the way iPhones and iPads do']],
    words: [[/\b(iphone|ipad|ipod|galaxy (s|a|z|note|tab)\w*|galaxy-\w+|pixel[- ]\d\w*|oneplus|redmi|SM-[A-Z]\d{3}\w*|xperia)\b/i, 8]],
    names: [[/^android[-_][0-9a-f]{6,}|\btablet\b|['’]?s[- ](phone|mobile)\b/i, 6], [/^android(?![ -]?tv)/i, 3]],
    doors: [[62_078, 7, 'It syncs the way iPhones and iPads do']],
  },

  tv: {
    makers: [
      [/^(Roku|Vizio)$/, 6, 'TVs and streaming boxes'], [/^(TP Vision.*|Funai.*)$/, 4, 'TVs'], [/^(LG|Panasonic|Sharp|Sony|Samsung|Hisense|TCL|Skyworth.*|Vestel.*|Changhong.*|Konka.*)$/, 2, 'TVs, among other things'],
      [/^Nintendo$/, 5, 'game consoles'], [/^(Barco|Barco .*|BenQ.*|ViewSonic|NEC Display.*)$/, 4, 'screens and projectors'],
    ],
    offers: [
      [mdns('googlecast'), 4, 'It can be cast to'], [mdns('androidtvremote2?|roku-rcp|viziocast|samsungmsf|lg-smart-device'), 7, 'It takes commands from a TV remote app'], [mdns('amzn-wplay'), 2, 'It works with Amazon’s apps'], [upnp('mediarenderer'), 3, 'It plays video and music sent to it'],
      [upnp('tvdevice|remotecontrolreceiver|smarttv|dial'), 5, 'It takes commands the way smart TVs do'], [mdns('airplay'), 2, 'It plays what iPhones send it'], [hap('24|31'), 8, 'It tells Apple Home it is a TV'], [mdns('mediaremotetv'), 6, 'It takes commands from an Apple TV remote'],
    ],
    models: [[/^Samsung$/, /\b(QN|UN|UE|UA|QE|GQ|HG)\d{2}[A-Z]\w{2,}/, 8], [/^LG$/, /\b(OLED\d{2}\w+|\d{2}(U[KMNPQRST]|LM|NANO|QNED)\d{2}\w*)/, 8], [/^Sony$/, /\b(KD-?|XR-?|K-)\d{2}\w+/, 8]],
    words: [[/\b(apple ?tv|chromecast|fire ?tv|roku|bravia|android ?tv|google ?tv|smart ?tv|web ?os ?tv|viera|aquos|mi ?box|nvidia shield|xbox\w*|playstation|nintendo|libreelec|coreelec|tivo|epson web control)\b|\[(LG|TV|Samsung)\]/i, 8]],
    names: [[/\btv\b|\b(television|projector|kodi|signage|shield)\b|\b(menu|sign|info) ?(screen|board)\b|\bPS[345]\b|^AFT[A-Z]/i, 7]],
    doors: [[8009, 3, 'It can be cast to']],
  },

  speaker: {
    makers: [[/^Sonos$/, 8, 'speakers'], [/^(Bose|Denon and Marantz|Bang & Olufsen|Bluesound.*|Lenbrook.*|Sound United.*|Linkplay.*|Edifier.*)$/, 5, 'speakers and amplifiers'], [/^(Harman|Yamaha)$/, 2, 'speakers and amplifiers, among other things']],
    offers: [
      [mdns('sonos'), 9, 'It says it is a Sonos speaker'], [upnp('zoneplayer'), 9, 'It says it is a Sonos speaker'], [mdns('spotify-connect'), 3, 'It plays Spotify by itself'], [hap('25|26'), 8, 'It tells Apple Home it is a speaker'],
      [mdns('raop'), 2, 'It plays music that iPhones send it'], [mdns('musc|heos-audio|bluos|linkplay|roonserver'), 6, 'It takes music from a speaker app'],
    ],
    words: [[/\b(homepod|chromecast audio|axis C\d{4}|nest (mini|audio|hub)|google home|home mini|amazon echo|echo (dot|show|studio|pop)|sound ?bar|sound ?touch|heos|bluesound|musiccast|symfonisk|volumio|moode|wiim|squeezebox|airport express|play:\d|marantz|onkyo|(AVR|RX)-\w+)\b/i, 9]],
    names: [[/\b(speakers?|music player|amplifier|stereo|\w+ echo)\b/i, 6]],
  },

  till: {
    makers: [[/^(Square|Clover|Ingenico|Verifone|PAX|Sunmi.*|Toshiba Global Commerce.*|PAR Technology.*|Dspread.*)$/, 6, 'tills and card terminals'], [/^NCR.*$/, 3, 'tills']],
    words: [[/\b(cash register|eftpos|(payment|card|square|pos) terminal|square (register|stand)|clover (mini|flex|station))\b/i, 8]],
    names: [[/(^|[-_. ])(till|pos)[-_ ]?\d*([-_. ]|$)/i, 7]],
  },


  /* ------------------------------------------------------------ things that run the building */
  controller: {
    makers: [
      [/^(Rockwell Automation|Allen-Bradley.*|Beckhoff.*|WAGO.*|Omron|B&R.*|Yokogawa.*|Pilz.*|Unitronics.*)$/i, 6, 'industrial controllers'], [/^(Siemens|Schneider Electric|Moxa|Advantech.*|Phoenix Contact)$/, 2, 'industrial equipment, among other things'],
      [/^(Crestron|Control4.*|Extron.*|AMX.*|Loxone.*|Lutron)$/i, 5, 'control systems for rooms and buildings'], [/^(Tridium.*|Distech.*|Johnson Controls.*|Carel.*|KMC Controls.*|Reliable Controls.*|Automated Logic.*)$/i, 6, 'building controls'],
    ],
    words: [[/\b(simatic|S7-\d{3,4}|(control|compact|micro)logix|modicon|bacnet|scada|building management|crestron|control4)\b/i, 8]],
    names: [[/\b(plc\d*|hmi\d*|bms)\b/i, 7], [/(?<!(game|domain|wireless|wlan|omada|network) )\bcontroller\b/i, 6]],
  },

  sensor: {
    makers: [[/^(Monnit|AKCP.*|AVTECH Software|HW group.*|Disruptive.*)$/i, 6, 'sensors']],
    offers: [[hap('10'), 8, 'It tells Apple Home it is a sensor']],
    names: [[/\b(thermometer|temperature|humidity|sensor|weather station|co2|air quality|leak|smoke (alarm|detector))\b/i, 7]],
  },

  door: {
    makers: [[/^(Paxton|Akuvox|Suprema|2N|Aiphone|Bird Home.*|SALTO.*|Dorlet|Inner Range.*|HID|HID Global|Crossmatch.*|Assa.*|Gallagher|DoorKing.*|ButterflyMX.*|Comelit.*|Gantner Electronic)$/i, 6, 'door access equipment']],
    offers: [[hap('6|12'), 6, 'It tells Apple Home it is a door or a lock'], [hap('4'), 5, 'It tells Apple Home it is a garage door']],
    models: [[/^Ubiquiti$/, /^UA-/, 9], [/^Hikvision$/, /\bDS-K\d/, 9], [/^Dahua$/, /\b(DHI-)?(VTO|ASI)\d/, 9], [/^Grandstream$/, /\bGDS37\d\d/, 9]],
    words: [[/\baxis (A1|A8|I8)\d{3}\b/i, 9]],
    names: [[/\b(door ?(reader|controller|station|access|entry|phone|bird)|intercom|access control(ler)?|card reader|turnstile|gate (opener|controller)|smart ?lock)\b/i, 9]],
  },

  iot: {
    makers: [
      [/^(Philips Hue|LIFX|Nanoleaf|Shelly|Tuya|Sonoff|Itead.*|Netatmo|ecobee|IKEA.*|Meross.*|Govee.*|Intellirocks.*|Aqara.*|Lumi United.*|Broadlink.*|Switchbot.*|Woan.*)$/, 5, 'smart home devices'],
      [/^Espressif$/, 4, 'the chip in many smart plugs and home-made gadgets'], [/^(iRobot|Roborock|Ecovacs.*|Dreame.*|Dyson)$/, 6, 'robot vacuums and home appliances'],
      [/^(SMA|SolarEdge|Fronius|Enphase|Sungrow|GoodWe.*|Growatt.*|Victron.*|myenergi|Wallbox.*|Tesla|Panoramic Power)$/, 5, 'solar, battery and car charging equipment'], [/^(Miele.*|BSH.*|Whirlpool.*|Daikin.*|Haier.*|Midea.*|GD Midea.*|Electrolux.*|Arcelik.*)$/, 5, 'home appliances'], [/^(Google Nest|Withings|Peloton.*)$/, 4, 'smart home devices'], [/^Belkin$/, 2, 'smart plugs and computer accessories'],
    ],
    offers: [
      [mdns('esphomelib|shelly|ewelink|miio|tplink|wled|hue|elg|nanoleafapi|lifx|leap|lutron|matterd?|octoprint|bambulab|tasmota'), 6, 'It works with smart home apps'], [hap('[235789]|1[3569]|2[0-389]|30'), 6, 'It works with Apple Home'],
    ],
    models: [[/^TP-Link$/, /\b(HS|KP|KL|KS|EP)\d{3}|\b(tapo )?[PL][1-9]\d{2}\w?\b|kasa/i, 8]],
    words: [[/\b(tasmota|wled|shelly\w*|sonoff|esphome|esp[-_ ]?(32|8266)|hue bridge|philips hue|roomba|roborock|powerwall|octoprint|bambu ?lab)\b/i, 8]],
    names: [[/\b(smart ?(plug|bulb|light|switch|socket)|light (bulb|strip|switch)|lamp|robot vacuum|thermostat|air ?con(ditioner)?|heat ?pump|inverter|ev charger|3d printer)\b/i, 9]],
    doors: [[1883, 1, 'It passes messages between smart devices']],
  },

};
