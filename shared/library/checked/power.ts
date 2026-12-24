// Typed in from APC's operation manuals (the drawings of the back and their numbered lists) and data sheets, and from CyberPower's specification
// pages and photos of the back. 'Any speed' means that the maker doesn't say how fast the jack is.
// Some sockets are left out on purpose: the pair that only passes a network cable through surge protection, emergency power off, sensors,
// relay contacts, and the plugs for extra battery packs.
// The serial socket for setting up is counted as a console, whether it has nine pins or looks like a network jack.
export const COUNTED: Record<string, string> = {
  // The jack is SmartConnect, which only reports to APC's website. APC's answer FAQ000230321 says that it is 10/100.
  'apc-smt750rmi2uc': '1 rj45 100M management, 1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smt1000rmi2uc': '1 rj45 100M management, 1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smt1500rmi2uc': '1 rj45 100M management, 1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smt2200rmi2uc': '1 rj45 100M management, 1 console, 1 usb, 9 outlet, 1 inlet',
  'apc-smt3000rmi2uc': '1 rj45 100M management, 1 console, 1 usb, 9 outlet, 1 inlet',
  'apc-smc1000i-2uc': '1 rj45 100M management, 1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smc1500i-2uc': '1 rj45 100M management, 1 console, 1 usb, 4 outlet, 1 inlet',

  'apc-smt750rmi2u': '1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smt1000rmi2u': '1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smt1500rmi2u': '1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smt3000rmi2u': '1 console, 1 usb, 9 outlet, 1 inlet',
  'apc-smc1000i-2u': '1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smc1500i-2u': '1 console, 1 usb, 4 outlet, 1 inlet',
  'apc-smc2000i-2u': '1 console, 1 usb, 6 outlet, 1 inlet',
  'apc-smc3000rmi2u': '1 console, 1 usb, 9 outlet, 1 inlet',
  'apc-smt1500rmi1u': '1 console, 1 usb, 4 outlet, 1 inlet',

  // The -NC ones come with network card AP9641 in their slot. It adds a gigabit jack, two USB sockets and a micro USB one marked Console.
  'apc-srt1000rmxli': '1 console, 1 usb, 6 outlet, 1 inlet',
  'apc-srt1000rmxli-nc': '1 rj45 1G management, 1 console, 4 usb, 6 outlet, 1 inlet',
  'apc-srt1500rmxli': '1 console, 1 usb, 6 outlet, 1 inlet',
  'apc-srt1500rmxli-nc': '1 rj45 1G management, 1 console, 4 usb, 6 outlet, 1 inlet',
  'apc-srt2200rmxli': '1 console, 1 usb, 10 outlet, 1 inlet',
  'apc-srt2200rmxli-nc': '1 rj45 1G management, 1 console, 4 usb, 10 outlet, 1 inlet',
  'apc-srt3000rmxli': '1 console, 1 usb, 10 outlet, 1 inlet',
  'apc-srt3000rmxli-nc': '1 rj45 1G management, 1 console, 4 usb, 10 outlet, 1 inlet',

  // Four outlets on battery and two marked "SURGE ONLY".
  'cyberpower-or600erm1u-au': '1 console, 1 usb, 6 outlet, 1 inlet',
  'cyberpower-or1000erm1u-au': '1 console, 1 usb, 6 outlet, 1 inlet',
  'cyberpower-or1500erm1u-au': '1 console, 1 usb, 6 outlet, 1 inlet',
  // The ones that end in C have one jack marked "Cloud" instead of the pair for surge protection. Their pages leave its speed blank;
  // CyberPower's page for the same thing on a card (RCCARD100) says 10/100.
  'cyberpower-pr1000elcdrt1u': '1 console, 1 usb, 6 outlet, 1 inlet',
  'cyberpower-pr1000ert2uc': '1 rj45 100M management, 1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr1500ert2u': '1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr1500ert2uc': '1 rj45 100M management, 1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr2200ert2u': '1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pr1000ertxl2u': '1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr1000ertxl2uc': '1 rj45 100M management, 1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr1500ertxl2u': '1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr1500ertxl2uc': '1 rj45 100M management, 1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr2000ertxl2u': '1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr2000ertxl2uc': '1 rj45 100M management, 1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-pr3000ertxl2u': '1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pr3000ertxl2uc': '1 rj45 100M management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-ols1000ert2ua': '1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-ols2000ert2ua': '1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-ols3000ert2ua': '1 console, 1 usb, 10 outlet, 1 inlet',
  'cyberpower-ol1500ertxl2u': '1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-ol2000ertxl2u': '1 console, 1 usb, 9 outlet, 1 inlet',
  'cyberpower-ol3000ertxl2u': '1 console, 1 usb, 9 outlet, 1 inlet',

  // Power strips. The two APC ones with a network jack print "10/100" beside it. The other two jacks on CyberPower's, In and Out, join strips together.
  'apc-ap7920b': '1 rj45 100M management, 1 console, 8 outlet, 1 inlet',
  'apc-ap7921b': '1 rj45 100M management, 1 console, 8 outlet, 1 inlet',
  'apc-ap9559': '12 outlet, 1 inlet',
  'apc-ap9565': '12 outlet, 1 inlet',
  'cyberpower-pdu31004': '3 rj45 any speed management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pdu31005': '3 rj45 any speed management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pdu41004': '3 rj45 any speed management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pdu41005': '3 rj45 any speed management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pdu81004': '3 rj45 any speed management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pdu81005': '3 rj45 any speed management, 1 console, 1 usb, 8 outlet, 1 inlet',
  'cyberpower-pdu20bhviec12ra': '12 outlet, 1 inlet',
};
