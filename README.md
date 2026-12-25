# Farend

See your network closet in 3D, and what is on the far end of every cable.

![Two racks in Farend. One yellow lead is lit up from the switch, through the patch panel, to an access point in the taproom.](docs/racks.jpg)

Farend runs on a computer on your network. It looks around, finds what is there and, when it can ask your switches, works out
which port each thing is plugged into. You check what it found and say yes. After that you can:

- pick any port or cable and follow it to its far end, through the patch panels
- turn the lights off to see what is live, and each thing's way to the internet
- see what stops if a network cable or a power lead comes out, before you pull it
- hear about it when something stops answering, and where to start looking
- find out where the network and the record no longer agree
- print labels for the cables, and a code for the rack's door that shows whoever is standing there what is what

It works with any make of gear, on any private network. Nothing is sent anywhere, and it runs without the internet.

## Start it

You need [Node](https://nodejs.org) 22.18 or newer, and the newest one is best. Farend won't start with 23 or 25, which no longer
get security fixes, or with one before 26.15.1 in version 26, which has a security hole. In this folder, type:

```
npm install
npm run build
npm start
```

Then open http://localhost:4870.

To look around first, open http://localhost:4870/demo. It is a made-up brewery with two racks. There is nothing to sign in to,
and you can change whatever you like: it is all back to normal when you reload the page.

To open it from a phone, run it in Docker, on a NAS or on a Raspberry Pi, or start it with the computer, see
[docs/RUNNING.md](docs/RUNNING.md). Backups, going back to yesterday and every setting are in there too.

## The first ten minutes

1. **Make your login.** Whoever comes first is in charge, and can let in others later.
2. **Name the place and press *Scan this network*.** A small network takes about a minute. Farend only looks. It changes nothing
   on your gear, and nothing goes into the record until you say so.
3. **Put what it found in the record**, all at once or one by one.
4. **Put the gear in its rack.** Farend suggests where. Drag things to where they really are.
5. **Let it ask your switches.** Without this it knows what is on the network, but not which port each thing is on. On the
   Network page, under *Switches and consoles*, there are two ways:
   - **UniFi:** press *Add a UniFi console*. The key it needs comes from UniFi Network, under *Settings*, *Control Plane*,
     *Integrations*. Viewing is all Farend uses it for.
   - **Anything else:** most managed switches answer to SNMP. Turn it on in the switch, then give Farend the same community name
     or login.

No managed switches? Connect the ports by hand, or bring in a spreadsheet.

## What it does to a network

It reads. It calls each address in the network you chose, asks what answers for its name, and looks at the front page of
anything with a web page. It never signs in to a device, never guesses a password, never changes a setting, sends nothing to
printers' print ports, and leaves industrial controllers' own ports alone.

Private addresses are all it will scan, unless you decide otherwise. Keys and logins you give it are encrypted on the disk,
never shown again, and used only at the site you add them to unless you say every site.

## For whoever works on it

| Command | What it does |
|---|---|
| `npm run dev` | The server and the website together at http://localhost:4871, reloading as you type |
| `npm run check` | Types, then every test |
| `npm run e2e` | People using Farend from their first day on: the real build, a real browser, pretend networks (Linux only) |
| `npm run lab` | The scanner on two dozen pretend networks, marked against what is really there (Linux only) |
| `npm run build:demo` | The sample site on its own, in `dist-demo`, for any plain web host |

[docs/DESIGN.md](docs/DESIGN.md) says who it is for, how it is put together, how it should look and sound, and the rules it must
never break. [test/lab/README.md](test/lab/README.md) explains the pretend networks.

## Licence

[MIT](LICENSE): use it, change it and pass it on as you like. What Farend is built from has licences of its own, listed at
`/licences.txt` in a running Farend.
