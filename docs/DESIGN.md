# Farend: design

Farend draws a network closet in 3D, reads the network it sits on, and shows what is on the far end of every cable.

It is our own take on the same job PatchTracks does. It has its own name, look, words and code. Nothing is copied from
PatchTracks: not text, not artwork, not data, not code.

## Who it is for

People who look after networks: an IT technician with twenty client sites, or someone with a box of blinking lights in
the hall cupboard. They are often standing in front of the rack with a phone in one hand. They know networks but they
want plain answers: *what is this cable, what is on the end of it, and what stops working if I pull it out?*

## What makes it different

1. **It fills itself in.** PatchTracks is typed in by hand. Farend looks at the network, finds what is there, and (when
   it can ask the switches) works out which port each thing is plugged into. People confirm rather than type.
2. **It notices when the record is wrong.** The record and the network are compared after each scan. Differences become
   suggestions with a one-click fix.
3. **It works on any network, and it stays yours.** It runs on a computer on the site. No cloud, no account with us, no
   internet connection needed. Every font, icon and script is served by Farend itself.

## Goals for this version

- A public front page, a full working sample site that needs no sign-in, and the real app behind a sign-in.
- Sites, rooms, racks, devices, ports, cables, photos, notes, history, undo, roles (admin, editor, viewer).
- 3D racks with real port layouts; a flat drawing of the same rack for printing and for machines without 3D.
- Follow a cable; path back to the internet; "what stops if this stops", for the network and for power.
- Scan any network with an ordinary user account. Ask switches over SNMP. Ask a UniFi console with an API key.
- Suggestions, change watching, a view-only page behind a QR code, printed labels and rack sheets, import and export.
- An on-site helper for networks the server can't reach.

## Not in this version

Tickets and technician scheduling (people already have a system for that), billing, a hosted cloud version, changing
settings on network gear. Farend only ever reads from the network.

## Rules that must never be broken

- **Never contact a real network while building or testing.** The owner has asked us to leave the home network alone for now.
  Tests use loopback (127.0.0.0/8), simulators in this repo, or a private Docker network made for the test and removed
  after. Never run a scan with a target or an interface on the local LAN. Never read this machine's ARP table into a
  file, fixture, screenshot or message.
- **No real details in the repo.** Fixtures use the example ranges: hardware addresses `00:00:5e:00:53:xx`, IPs
  `10.20.0.x`, `192.0.2.x`, `198.51.100.x`, `203.0.113.x`, names from the sample brewery.
- **Reads only.** The scanner never logs in to web pages, never guesses passwords, never writes over SNMP. The only
  community it tries without being told is `public`.
- **Gentle.** Never send bytes to printer ports (9100 to 9107) or to industrial control ports (102, 502, 1911, 4840,
  9600, 20000, 44818, 47808). A connect check is the most that is allowed on 9100; the others are not touched.
- **Private addresses only** unless the person running Farend set `FAREND_ALLOW_PUBLIC=1`.
- **Never inside the server itself.** A scan from the website can't look at 127.x addresses, because whoever may scan isn't always
  somebody who may use that computer, and some programs trust anyone who can reach them there. The helper and the terminal can.
- **Secrets go in, never out.** SNMP and UniFi keys are encrypted on disk, never returned by the API, never logged. Each is for
  one site, or for every site when whoever adds it says so.
- **Everything works offline.** No request to any outside server, ever, from the page or the server.

## Words

Write the way you would explain it to a mate at the rack. Sentence case everywhere. Active voice.

| Say | Not |
|---|---|
| far end | endpoint, termination |
| cable, lead | link, connection object |
| on the network | discovered host |
| the record | documentation, CMDB |
| gone quiet | offline, unreachable, down |
| Scan this network | Run discovery |
| hardware address (MAC) the first time, MAC after | physical address |
| IP address, as the name of a box, a fact or a column | Address, which is where a site is |
| Internet box, Battery backup, Power strip | CPE, UPS (fine in brackets), PDU |
| Lights off | X-ray |
| Not written down | Unknown, None, N/A, or a likely guess |
| confirm, to confirm | verify, check off, mark as right |
| to do | issues, alerts, needs attention |

- Buttons say what happens: *Add to the record*, then the message says *Added to the record*.
- Errors say what went wrong and what to do. They don't apologise and never show a code on its own.
- Empty screens say what will be here and give the button that fills it. That button really has to fill it: a cable puts nothing on
  a map without equipment, so an empty map offers *Add equipment*. Until there is any at a site, that is in plain sight on the bar under
  the racks too, in place of the buttons for moving and connecting it.
- Every page has one `h1`, also while it is empty. The racks and the map have theirs for screen readers only.
- Numbers get words around them: "9 free ports, 4 with PoE", not "9 / 4".
- Names for kinds of device, cable, speed and colour come from `shared/words.ts`. Don't invent others.
- Two counts of different things have different names. *To do* is everything there is to do about devices or cables, whatever the
  reason: flagged, gone quiet, no link, to confirm. *Worth a look* is only what a scan found that the record doesn't say.
- A number that can be pressed leads to a list with exactly that many in it (`todoLink` in `web/app/where.ts`).
- Find anything also goes to every page and does what can be done from anywhere. A new page or window goes into `web/app/ways.ts` too,
  with the other words people have for it.
- Australian and British spelling: colour, grey, fibre, metre. Code identifiers may use American spelling.

Never use: tracked-out capitals above headings, middle dots between facts, "Word — fragment" labels, arrows on the end
of button text, one highlighted word in a headline, monospace type for small data. Use commas and sentences.

## Look

**The idea: a comms cupboard with the light on, and with the light off.** With the lights on you see what is there: pale
wall, black rack, coloured leads. Turn them off and you see what is live: port lights, glass equipment, light running
down the cables. The site's theme switch is a light switch.

**Colour is reserved for things that are coloured in the real world**: cable jackets, port lights, label tape. The page
itself is neutral. The one accent is **jacket yellow**, the colour of a cable tester and of the cable you are following.
It marks the main action and the thing being followed, and nothing else.

Tokens live in `web/styles/tokens.css`. Never write a raw colour in a view; use the token.

| Token | Lights on | Lights off | For |
|---|---|---|---|
| `--wall` | `#e3e8e6` | `#1c2224` | the page |
| `--panel` | `#eff3f1` | `#252c2f` | panels |
| `--sheet` | `#fafcfb` | `#2f373a` | inputs, menus, cards that float |
| `--ink` `--ink-2` `--ink-3` | dark to mid | light to mid | text: main, secondary, quiet |
| `--line` `--line-2` | hairlines, control edges | | structure |
| `--jacket` with `--on-jacket` | `#ffc61a` on `#1a2123` | same | main action, followed cable |
| `--good` `--slow` `--bad` | text-safe | text-safe | states |
| `--led-good` `--led-slow` `--led-bad` | bright | bright | the lights themselves |

**Type: Mona Sans, one family in three widths**, the way a label maker has three widths. Wide (`--wide`) for headlines,
normal for everything, narrow (`--narrow`) for label tape and dense port numbers. Numbers are tabular with a slashed
zero wherever they line up or could be misread (`.num`). No other typeface.

**A colour nobody has said** is never shown as one somebody might have. A swatch is a dashed outline. A lead that is drawn is
pale with fine dark rings (`leadStyle` in `web/draw/lead.ts`, the pattern `rings` in the 3D view), because plain pale would
pass for a white or grey lead. Lines on the map stay plain, because dashes there mean something else. On paper there is nothing.
*Not written down* comes first in a form and last in a filter.

**A colour is always said in words as well** ("Yellow Cat 6"), because not everybody can tell green from orange and not every
printer can show it. Leads come in twelve colours here. Another system's export can hold any shade, and that is kept and drawn as it is,
but it is called by the everyday word (`shadeWord` in `shared/shades.ts`), so every green is found under *Green*.

**On paper no word is cut short.** Nobody can hover over a sheet to read the rest, so it goes on to another line
(`web/views/share/print/lines.ts`). Which words go on which line comes from how wide the letters are, before anything is drawn, so
the pages are the same on screen, on paper and in a test. Nothing but a line to cut along comes closer than 7 mm to the edge,
because office printers leave the last few millimetres white.

**Label tape** (`<Tape>`) is for text that is really printed on a label: cable labels and port names. White tape by
default, yellow tape when it needs a look. Not a general badge.

**Port lights**: green, linked at full speed. Orange, linked but slower than it should be. Red, should be working and is
not. Dark, nothing plugged in or nobody has told us. A small bolt means it is powering something.

**Eight wires.** A network cable has eight wires in a fixed colour order (T568B, `WIRES` in `shared/words.ts`). A scan
has eight steps. The scan screen is a cable tester's wire map: each step finishing draws one wire across. The logo is
the same eight wires.

**Shape.** 2px corners on tape, 6px on controls, 10px on floating panels, square for things that fill an edge. Hairlines
give structure. Shadows only on things that float over the 3D view: panels, menus, dialogs.

**Motion.** 120 to 250 ms, ease-out in, ease-in out, only `transform` and `opacity`. Nothing loops except light in
cables while the lights are off. `prefers-reduced-motion` gets the same information with no movement.

No gradients, no glows (real LEDs in the 3D view excepted), no `transition: all`, no pure black or white, no raw
z-index numbers outside a component that isolates itself (`--z-*` tokens for true overlays).

**No look may hang on which stylesheet loads last.** The build decides that order from what imports what, so it changes with
work somewhere else entirely, and the racks were once invisible because of it. Where a piece gets a class from the page that
uses it, the piece says how it looks itself with `:where(.view)`, which weighs nothing, so that the page has the last word. Where a
piece should decide after all, the page tells it a wish in a custom property (`--wish` in `web/views/edit/gear/gear.module.css`).
Only `web/styles/base.css` and the kit are sure to come first. The stories look for this after every step (`test/e2e/undecided.ts`).

**Quality floor.** Works at 360px wide and by touch (targets at least 40px on touch). Everything works from the keyboard
with a visible focus ring. Text meets WCAG AA. 3D views always have a list or table that says the same thing. Every
screen has designed loading, empty, error and no-permission states.

**Where the card goes.** What is selected shows in a card. On a big screen it stands beside the page. On a phone held
upright it is a sheet that slides up over the page. On a phone on its side, which has width to spare but no height, it
stands beside the page again. `useBeside` in `web/app/wide.ts` and the media queries in the stylesheets say this in the
same words, so change them together. `--aside` is how much of the right side the card takes up, and `--notch-l` and
`--notch-r` are how far a phone's camera and round corners come into the page: pictures run under them, words never do.

**Bars of buttons.** They stay on one line on every screen and with letters of any size. `useFit` in `web/ui/fit.ts` measures the
bar and says how much it has to go without, and the bar says what goes first: words nobody would miss, then the words on buttons,
then buttons into the menu. A button that is only a picture is an `IconButton`, which has a tip and a name to read aloud. Hiding
the words of a `Button` in a stylesheet leaves it without either.

**Larger letters.** Every size of letter is in `rem`, so it follows what somebody has set in their own browser, which can be half
as large again. Whatever makes room for words goes by the letters as well: `em` in a media query, `rem` in a container query and
for a column or a box that words have to fit in, and `forLetters()` and `rem()` in `web/app/wide.ts` for what is measured or worked
out in code, such as how much of the sheet shows on a phone while it is down. What is about a picture or a drawing stays in pixels,
and so does the width at which the page changes its whole layout (940 px). Where two things no longer fit beside each other, one goes
under the other before any word is cut short. The story `journey` goes through every page this way.

**Words beside a drawing.** A drawing gets as small as its room, and the words beside it don't. The names next to a flat rack are the
size of small text everywhere else (`web/draw/beside.ts`), whether the rack is as wide as a laptop's screen or a phone's. Where two
lines no longer fit beside one unit, the second one goes, and only a rack with more in it than there are lines makes the names smaller.

**A window with little height**, such as on a phone on its side or a laptop with everything enlarged, gives its room to what it
was opened for. Pictures shrink or go first. While somebody types to find something, the matches move up to where they can be
seen above the keyboard, at once and not smoothly, because the browser stops a smooth move at the next letter.

**Closing a window.** Nothing somebody filled in is thrown away without asking. A window says through `unsaved` on its `Dialog`
whether something would be lost, and then Escape, the cross, a click beside it, going back and closing the tab all ask first. Its
own *Cancel* button doesn't, because that is an answer already. A form that was only opened and looked at has nothing to lose
(`useChanged`). In a window with steps, Escape and going back lead to the step before, with everything as it was left there, and
the cross closes it (`useSteps` and `<StepsBack>` in `web/ui/steps.tsx`).

**A double press counts once.** Many people double-click buttons and links, because that is how files open. By the second press the
first has often put something else under the pointer: a window, the next thing in a list, another page. So a second press that lands
on something other than the first did, within half a second and in the same spot, is left out (`web/ui/twice.ts`). So is one that would
follow a link or send a form again, shut the menu that has just opened, or press a button that has other words on it by now. On the same
button it counts otherwise, which keeps + and − quick, so a button that adds or sends something has to be `busy` until that is done. The
3D picture looks after itself (`web/three/controls.ts`), because to the browser it is all one thing. A link to the page somebody is on
already leaves no second place in the browser's history.

**Going back.** On a big screen, where a card stands beside the page, each card somebody opens has a place of its own in the
browser's history, so going back returns to the one before, with the racks looked at the way they were then (`web/app/selection.ts`,
`web/views/rack/looks.ts`). Going along a list with the arrow keys leaves only one place. On a phone a card covers the page, and
going back takes it away. Either way, a window that is open closes first and the page under it stays (`web/ui/back.ts`). The tab is
named after the card, because that name is all the browser has to show for a place. Whatever has to know that somebody went back
asks `onReturn`: a `popstate` listener of its own may hear of it only once the next page has been drawn.

**Nothing goes in twice by accident.** Whoever looks for equipment to add sees what is in the record already under the same words,
with a button that puts it in the unit they picked or shows it (`web/views/edit/gear/Known.tsx`). A name or an address that
something else has is pointed out beside its box, and never refused, because both can be right.

**What stays put over a page.** The bar along the top and a phone's tabs along the bottom are fixed over the page, and the page
keeps clear of both by itself (`--bar-h` and `--below` in `web/styles/tokens.css`, `scroll-padding` in `base.css`), so nothing
the keyboard or a link goes to ends up underneath them. Something else that stays put, such as headings above a list, goes at
`--stick`, and what scrolls under it gets a `scroll-margin` as high as it is.

**Where the keyboard goes.** Moving to another page puts it on the page's title, or on the card or the part of the page that the
address asks for, which is what a screen reader then reads out (`web/app/arrive.ts`). Choosing something in a list, on the map or
in a search with the keyboard goes on into its card (`intoCard()`), and closing the card goes back to where that was chosen. With a
mouse or a finger it stays where it is. Its mark is a line in `--ring`. On drawn gear, which comes in every colour, it is a pale
line inside a dark one (`--ring-gear`), and on a surface that isn't the colour of the page `--ring` is `currentColor`.

**Windows' contrast themes** swap the page's colours for a few of their own and take its shadows away. So what is chosen always
says so with `aria-current`, `aria-selected`, `aria-pressed` or a ticked radio button: `web/styles/contrast.css` goes by those,
and a class of its own would show nothing there. A button whose menu has something chosen in it has `data-on`. Whatever floats has
`outline: var(--rim)` for an edge. Whatever shows the colour of a real thing, such as a cable, a light or a sheet of paper, keeps
it with `forced-color-adjust: none`.

**Picking a port.** A whole rack on a laptop draws a socket five pixels wide, which nobody can hit. So while connecting, a
port only counts once it is big enough on the screen (`TOO_SMALL_TO_JOIN` in `web/three/pick.ts`). Before that, picking the
equipment comes closer until its ports are (`EASY` in `web/three/frame.ts`). Every port can be reached in three presses on any
screen, and `web/three/reach.test.ts` says so. A press just past the edge of a port still means that port, so nothing is dead
between two of them. A press that does nothing says why, and says what to do instead: on equipment whose ports are easy to pick
already, it is "Pick a port on Core switch.", and the card beside the mouse doesn't promise to come closer there.

## How it is built

One TypeScript package. Node 22.18 or newer runs the server's `.ts` files directly, so: relative imports with the
`.ts` ending, `import type` for types, no enums, no parameter properties, no path aliases, no decorators.

| Folder | What | Runs in |
|---|---|---|
| `shared/` | data shapes, change operations, port geometry, tracing, comparing record and network, equipment, sample site | both |
| `discovery/` | the scanner | Node |
| `server/` | HTTP API, storage (`node:sqlite`), sign-in, scans, photos | Node |
| `web/` | React 19 pages, the UI kit, the three.js rack | browser |
| `test/` | simulators and end-to-end checks | Node |

**A site is one document** (`Site` in `shared/schema.ts`). It only changes through `applyOps()` in `shared/ops.ts`. The
server, the website and the sample site run the same function, which gives instant edits, undo and history for free.

**A change can be undone long after the page it was made on is closed.** With each line of the history the server keeps what
takes it back, and how the change left the few things that touches (`shared/past-change.ts`): the last 500 changes of a site,
as long as they fit in 16 million letters. The website works out what can still be undone, the same way for a change made a
moment ago as for one from last month (`wayBack` in `web/app/undo.ts`). Whatever somebody has changed since stays as it is, and
that is said before anything happens. Undoing is a change like any other, so it can be undone too.

**What the network says is kept apart** (`SiteLive`). Nothing from a scan touches the record until a person says yes.

**The record holds only what somebody said, or what the sockets settle.** A switch can tell what a cable joins, never what it
looks like, and a spreadsheet may leave that out too. So a cable's `color` can be `null` and its `kind` can be `'unknown'`. Two
power sockets can only be joined by a power lead, so that much is filled in (`sureBetween` in `shared/joins.ts`). A form may say
what most people would use, but doesn't choose it for them. A picture has to draw something, so it draws the usual cable for the
sockets (`drawnAs`), which `KnownKind` makes sure of.

**The website talks to a `Backend`** (`web/app/backend.ts`). `HttpBackend` calls the server through `shared/routes.ts`;
`DemoBackend` keeps the sample site in memory and plays a pretend scan, so the front page demo needs no server.

**What somebody may do can change while their page is open.** The server tells their own pages, and a page that is refused
something or comes back into sight asks as well (`web/app/notice.ts`). Whatever depends on it reads `can()` or `useCanEdit()` as
it draws, so buttons and windows come and go by themselves, and a message says why.

**The 3D rack is plain three.js** behind the `RackScene` interface (`web/three/types.ts`). React never reaches inside.

**Every drawing of a thing comes from the same layout.** `shared/faceplate.ts` says where each socket is, and
`web/draw/faces.ts` finds room for the rest: name, maker, drives, screen, vents. The 3D rack and the flat drawings on
screen and on paper all use both, so they can't disagree. `web/draw/flat.ts` picks the side to show when there is room for
one: `sideToShow` to know a thing by, `socketSide` when it is about the ports. `Template.drives` is how many drives slide
out of the front. null means nobody has said, and the drawing guesses.

**The scanner** has eight steps, matching the eight wires:

1. `network`: which networks this machine is on
2. `sweep`: call every address (a stray UDP packet makes even silent devices answer ARP; then ping; then a TCP knock)
3. `addresses`: read hardware addresses from the operating system's table; look up makers
4. `names`: DNS, mDNS, NetBIOS, UPnP, WS-Discovery, Ubiquiti and MikroTik discovery
5. `services`: which common doors are open, and what is behind them
6. `switches`: SNMP and UniFi: ports, speed, PoE, VLANs, learned addresses, neighbours
7. `cables`: work out what is plugged into which port
8. `kinds`: decide what each thing is, and say why

Every step can fail or be skipped without stopping the next.

**Whatever listens to a network runs apart from the website.** `server/apart.ts` starts a program (`server/scanner.ts`) for each
scan, each login that is tried and each look at where this computer is. It gets its job, logins included, as a message, and says
how it is going the same way. It may use 2 GB, ignores Ctrl+C, and leaves as soon as the line to Farend closes. So when it runs
out of memory, gets stuck or falls over, only that job is lost, and the person is told. The helper and `discovery/cli.ts` are
programs of their own already. `discovery/plan.ts` holds the few questions that send nothing, for the website to ask itself.

### Networks it must cope with

Any private range and any mask from /32 to /16 (bigger needs a smaller range chosen). Several adapters on one network.
VPN, Docker, Hyper-V and WSL adapters. Networks reached through a router, where hardware addresses can't be seen.
Routers that answer for every address (proxy ARP). Wi-Fi that keeps devices apart. No DNS, no gateway, no internet,
link-local only. One device with several addresses. Virtual router addresses (VRRP, HSRP). Phones that change their
hardware address. Non-English Windows. Slow, broken or hostile replies: every string from the network is trimmed,
stripped of control characters and treated as untrusted.

Anything on a network can answer, and may lie about how much there is. So everything read from it has a limit on both the
number of things and their size, what is kept is a copy (a piece of a packet keeps the whole packet in memory), and no list
from the network is searched from the start for each thing in another one. Whatever is still a long sum lets others have a
turn (`breathe()`). JSON is counted before it is opened (`canOpen()`), because a list of empty things takes up twenty times
its size in memory.

### Safety on the server

Scrypt password hashes; random session ids in `HttpOnly; SameSite=Strict` cookies (`Secure` over HTTPS); wrong passwords
counted per place (one address, or one IPv6 /48) and per account, where a browser that has signed in before has tries of its
own, so strangers can't lock its owner out; every route's access level enforced from `shared/routes.ts`; every body
validated; strict Content-Security-Policy; share codes of 128 random bits that show only what a passer-by should see. It
listens on this machine only until told otherwise (`FAREND_HOST`); setting up from another machine needs the code printed
in the terminal. Browsers are told to insist on HTTPS only at a name without a port: they stretch that over every port of
the name, so on a tailnet it would shut people out of whatever else there speaks plain HTTP.

A UniFi console has a home-made certificate that nobody else vouches for. Farend remembers which one it had when its login
first worked, and checks that before it sends a single byte, so nothing else that answers at that address ever gets the key.
An admin can accept a new certificate after a reset or a replacement.
