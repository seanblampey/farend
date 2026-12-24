// Typed in from the picture of the back and its numbered list in each Dell owner's manual, with the counts and speeds from Dell's technical specifications, and
// from the "Rear View" and "Interfaces" of each HPE QuickSpecs. Only the back is counted, as it comes: video sockets, card slots and anything the maker calls
// optional are left out. The R630, R640, R730 and R740 are counted with the network card that has four gigabit jacks. "Serial" is a nine-pin socket.
// Dell's manuals for these don't print the speed of the iDRAC jack. The one for the R230 calls its iDRAC jack 1 GbE.
export const COUNTED: Record<string, string> = {
  'dell-r240': '2 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 1 inlet',
  'dell-r250': '2 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 1 inlet',
  'dell-r340': '2 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r350': '2 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r440': '2 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r450': '2 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  'dell-r540': '2 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r550': '2 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  'dell-r630': '4 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r640': '4 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r650': '2 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  'dell-r650xs': '2 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  'dell-r730': '4 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r740': '4 rj45 1G, 1 rj45 1G management, 1 console, 2 usb, 2 inlet',
  'dell-r750': '2 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  'dell-r750xs': '2 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',

  'hpe-dl20-gen10': '2 rj45 1G, 2 usb, 1 inlet',
  'hpe-dl20-gen10-plus': '2 rj45 1G, 1 rj45 1G management, 2 usb, 1 inlet',
  'hpe-dl360-gen10': '4 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  'hpe-dl380-gen10': '4 rj45 1G, 1 rj45 1G management, 2 usb, 2 inlet',
  // The iLO jack of the MicroServers comes with an optional kit.
  'hpe-microserver-gen10-plus': '4 rj45 1G, 4 usb, 1 dc',
  'hpe-microserver-gen10-plus-v2': '4 rj45 1G, 4 usb, 1 dc',
  'hpe-microserver-gen11': '4 rj45 1G, 4 usb, 1 dc',
};
