# Running Farend

Farend is one program. It shows the website, keeps everything it knows in one folder, and does the scanning from the computer
it runs on. So give it a computer that is always on and is on the network you want to see: a PC, a NAS or a Raspberry Pi will do.

It never needs the internet once it is built, and it never sends anything out.

- [On a PC](#on-a-pc)
- [Let phones and other computers open it](#let-phones-and-other-computers-open-it)
- [In Docker](#in-docker)
- [On a NAS](#on-a-nas)
- [On a Raspberry Pi](#on-a-raspberry-pi)
- [Start it with the computer](#start-it-with-the-computer)
- [Networks it can't reach: the on-site helper](#networks-it-cant-reach-the-on-site-helper)
- [Back up and restore](#back-up-and-restore)
- [Update it](#update-it)
- [Every setting](#every-setting)
- [Behind another web server, or on the internet](#behind-another-web-server-or-on-the-internet)
- [When something is wrong](#when-something-is-wrong)

## On a PC

This is the same on Windows, Mac and Linux.

1. Install [Node](https://nodejs.org) 22.18 or newer, and the newest one is best. Type `node --version` to see which one you
   have. Farend won't start with 23 or 25, which no longer get security fixes, or with one before 26.15.1 in version 26, which
   has a security hole.
2. Open a terminal in the Farend folder and type these, one at a time:

   ```
   npm install
   npm run build
   npm start
   ```

3. Open http://localhost:4870 in a browser on the same computer. The first visit makes your admin account. Any browser from
   2024 or later will do: Safari 17, Chrome or Edge 120, Firefox 125, or newer.

Press Ctrl and C to stop it. From then on `npm start` is all it takes.

Everything Farend needs ends up in the `dist` folder. To run it on another computer, copy that folder across and type
`node dist/farend.mjs`. The other computer needs Node, but nothing else.

## Let phones and other computers open it

To begin with, only the computer Farend runs on can open it. To let in everything on your network, start it with `FAREND_HOST`
set to `0.0.0.0`:

| Where | What to type |
|---|---|
| Windows, in PowerShell | `$env:FAREND_HOST = "0.0.0.0"; npm start` |
| Mac or Linux | `FAREND_HOST=0.0.0.0 npm start` |

Farend then prints the address to use, such as `http://10.0.0.5:4870`. Open that on the phone.

If you make the first account from a phone or another computer, it asks for a code. The code is printed where you started
Farend. This stops anyone else on the network from getting in before you do.

**If the phone can't open it:**

- The phone has to be on the same network. Mobile data won't work, and guest Wi-Fi usually keeps phones away from everything else.
- The computer's firewall may be in the way. On Windows and Mac, say yes when it asks about Node, and on Windows choose private
  networks. On Linux with ufw, type `sudo ufw allow 4870/tcp`. With firewalld, type
  `sudo firewall-cmd --permanent --add-port=4870/tcp` and then `sudo firewall-cmd --reload`.

**Before you print any QR codes**, make sure the address will last. Routers hand out new addresses from time to time, and a code
printed with the old one stops working. Tell your router to always give this computer the same address, or give it a name.
Then choose that address in Farend's settings, under *Address on QR codes*, and every link and code will use it.

## In Docker

On Linux, open a terminal in the Farend folder and type:

```
docker compose up -d
docker compose logs farend
```

The first line builds Farend and starts it. That takes a few minutes and needs the internet, but only the first time. The second
line shows where to open it, and the code for making the first account.

Farend uses this computer's network directly (`network_mode: host` in `compose.yaml`). A container normally gets a small private
network of its own, and a scan from in there finds other containers instead of your switches.

Everything it knows is kept in a Docker volume called `farend-data`. It stays when you update or remove the container.

### Docker on Windows and Mac

Docker runs inside a small computer of its own there. Even with its own host network setting switched on, Farend can't see
hardware addresses or call the whole network from inside it. Running it [without Docker](#on-a-pc) works better.

If you would still like the website in Docker, let the on-site helper do the looking:

1. In `compose.yaml`, take out the `network_mode: host` line and take the `#` off the two `ports` lines below it.
2. Type `docker compose up -d`, then open http://localhost:4870.
3. [Add an on-site helper](#networks-it-cant-reach-the-on-site-helper) and run it on the same computer, outside Docker, with
   `--server http://localhost:4870`.

## On a NAS

Most NAS boxes that run Docker can run Farend. Copy the Farend folder onto the NAS, sign in to it over SSH, and type
`sudo docker compose up -d` in that folder. If your NAS has a screen for this (Container Manager on a Synology, Container
Station on a QNAP), you can make a project from `compose.yaml` there instead.

If the NAS is too slow to build it, build it on a PC that has Docker and carry it across. Use `linux/amd64` for a NAS with an
Intel or AMD processor, and `linux/arm64` for one with an ARM processor.

```
docker build --platform linux/arm64 -t farend .
docker save farend -o farend.tar
```

Copy `farend.tar` and `compose.yaml` to the NAS, then type this there:

```
sudo docker load -i farend.tar
sudo docker compose up -d
```

**To keep the data in a folder you can see**, change `farend-data:/data` in `compose.yaml` to the folder, such as
`/volume1/farend:/data`. Farend runs as user number 1000, which has to be allowed to write there. If it isn't, the log says so.
Add a line such as `user: "1026:100"` under `container_name` with the numbers of whoever owns the folder. Typing `id` on the NAS
shows yours.

## On a Raspberry Pi

A Pi 3 or newer is plenty. Use a network cable if you can, because Wi-Fi can hide some devices from it.

- **With Docker**, follow [In Docker](#in-docker).
- **Without Docker**, follow [On a PC](#on-a-pc). Building is slow on a Pi. It is quicker to type `npm install` and
  `npm run build` on a PC and copy the `dist` folder to the Pi. Then only Node is needed there, and
  `FAREND_HOST=0.0.0.0 node dist/farend.mjs` starts it.

## Start it with the computer

Docker already does this. Without Docker:

**Linux and Raspberry Pi.** Save this as `/etc/systemd/system/farend.service`, with your own user name and folder in it:

```
[Unit]
Description=Farend
Wants=network-online.target
After=network-online.target

[Service]
User=pi
WorkingDirectory=/home/pi/farend
Environment=FAREND_HOST=0.0.0.0
ExecStart=/usr/bin/env node dist/farend.mjs
Restart=on-failure
MemoryMax=2G
OOMPolicy=continue

[Install]
WantedBy=multi-user.target
```

Then type `sudo systemctl enable --now farend`. To see what it has printed, including the code for the first account, type
`journalctl -u farend`.

The two lines about memory keep a scan of a strange network from taking all there is. If a scan does run out, only that scan stops.

**Windows.** Save this as `farend.cmd` in the Farend folder, with your own folder and settings in it:

```
cd /d C:\farend
set FAREND_HOST=0.0.0.0
:start
node dist\farend.mjs
ping -n 11 127.0.0.1 >nul
goto start
```

The last two lines wait ten seconds and start Farend again, should it ever stop by itself.

In Task Scheduler, choose *Create Task*. Under *General*, choose *Run whether user is logged on or not*. Under *Triggers*, add
*At startup*. Under *Actions*, start that file. Under *Settings*, untick *Stop the task if it runs longer than*.

## Networks it can't reach: the on-site helper

Farend sees the network it is on. For a network somewhere else, such as a shop or a client's office, leave the on-site helper
running on any computer there. It looks at that network the same way, and sends what it finds back to the site in your Farend.

It only calls out to your Farend. Nothing has to be opened in the firewall at the other end, but the helper does have to be able
to reach your Farend's address, over a VPN or [over the internet](#behind-another-web-server-or-on-the-internet).

1. On the computer there, install [Node](https://nodejs.org), the same as [for Farend itself](#on-a-pc).
2. In Farend, open the site and go to *Network*. Under *A network this computer can't reach*, choose *Add a helper* and say where
   it will be.
3. Farend shows one command, which fetches the helper and starts it. Copy it now, because the token inside it is shown only once.
4. Paste the command into a terminal on the computer there. On Windows, use PowerShell.

It looks straight away, then as often as you chose, until you stop it.

The helper is a single file with nothing to install. Any browser can fetch it too, from your Farend's address with `/probe.mjs`
on the end. This starts it, with your own address and token:

```
node farend-probe.mjs --server http://10.0.0.5:4870 --token far_...
```

| Option | What it does |
|---|---|
| `--server` | The address you open Farend at. |
| `--token` | The token Farend showed you. You can put it in `FAREND_PROBE_TOKEN` instead, which keeps it out of the list of running programs. |
| `--every 30` | Minutes between looks, from 5 to 1440. If you leave it out, it is 15. |
| `--targets 10.0.0.0/24,10.0.1.10-50` | What to look at. If you leave it out, it is the network that computer is on. |
| `--gentle` | Goes slowly, for old or delicate equipment. |
| `--once` | Looks once, then stops. |

Good to know:

- To leave it running for good, set it up like [Farend itself](#start-it-with-the-computer), with `farend-probe.mjs` and its
  options in place of `dist/farend.mjs`. On Linux, add `RestartSec=900` below `Restart=on-failure`. The helper only stops when
  somebody has to do something, such as when it has been removed in Farend, and without that line it would start again at once and
  look at the network over and over.
- The helper keeps to the network it first looked at. If you take its computer somewhere else, it leaves the network there alone
  and carries on once it is back. It knows its own network by what is on it, which it notes in a small file beside itself, called
  `farend-probe-` and some letters and numbers. If you move the helper for good, delete that file and start it again.
- The helper doesn't have the logins saved in Farend. It can only ask a switch what is plugged in where if the switch answers to
  the community `public`.
- If your Farend uses a certificate you made yourself, start the helper with `NODE_EXTRA_CA_CERTS` set to the certificate's file.
- If the computer is lost or the token gets out, remove the helper in Farend. Its token stops working at once.
- After you update Farend, get the helper again so that both stay in step.

## Back up and restore

Everything is in the data folder: `farend.db` (people, sites, history and settings), `photos`, and `secret.key`, which unlocks
the logins saved for your switches. If you haven't changed `FAREND_DATA`, the folder is `data` inside the folder you start
Farend from.

### Go back to an earlier day

Once a day, Farend puts a copy of `farend.db` in `copies`, inside the data folder, and keeps the last seven. If somebody has
removed the wrong site, or `farend.db` is damaged, you can go back to one of them. Stop Farend, then type these in the folder
you start it from:

```
node dist/farend.mjs --restore
node dist/farend.mjs --restore 2026-12-20
```

The first line says which copies there are, and the second puts one of them back. Each was made just after midnight on its day
(in Docker, midnight UTC), or a minute after Farend started if that was later. Then start Farend again. People and passwords are
as they were on that day, and everyone has to sign in again. Anyone you have removed since then can too, so remove them again.

What was there before is kept in the data folder, and Farend says what it is called now. If you change your mind, you can go
back to that in the same way. Once you are sure, you can delete it.

In Docker, type these instead:

```
docker compose stop
docker compose run --rm farend node /farend/farend.mjs --restore
docker compose run --rm farend node /farend/farend.mjs --restore 2026-12-20
docker compose start
```

Photos and `secret.key` aren't in these copies. They stay where they are, and Farend keeps every photo that one of the copies
still needs.

**These copies don't replace a backup.** They are on the same disk as everything else. If that disk dies or the data folder is
deleted, they are gone too.

### Back up everything

**To back up**, stop Farend, copy the whole data folder to another disk or computer, and start Farend again. Keep all of it
together, and keep it somewhere private.

**To restore**, stop Farend, rename the data folder, put the backup in its place, and start Farend again. Don't copy the backup
over the old folder. After a crash or a power cut, the latest changes are in a file of their own in there, and they would be
mixed into the backup.

**If a program backs up this computer while Farend is running**, it may catch `farend.db` in the middle of a change. The copies
in `copies` are always whole. So after you put such a backup in its place, [go back](#go-back-to-an-earlier-day) to the newest
of them.

In Docker, type these in the Farend folder. If you keep the data in [a folder you can see](#on-a-nas), back up that folder as
above instead. The first set makes `farend-backup.tar.gz`:

```
docker compose stop
docker run --rm -u 0 -v farend-data:/data -v "$PWD:/backup" farend tar czf /backup/farend-backup.tar.gz -C /data .
docker compose start
```

These put it back. The first line throws away everything that is there now, the daily copies included. If any of that may still
be worth something, back it up first, under another name. On a computer that has never run Farend, leave the first line out.

```
docker compose down --volumes
docker compose create
docker run --rm -u 0 -v farend-data:/data -v "$PWD:/backup" farend tar xzf /backup/farend-backup.tar.gz -C /data
docker compose start
```

You can also save one site to a file, photos and all, under *Share and print*. Any other Farend can bring it in from its list of
sites. The file leaves out people, history, scans and saved logins.

## Update it

Back up first. An older Farend can't open data that a newer one has saved.

- **Without Docker**, put the new files over the old ones, then type `npm install` and `npm run build`, and start Farend again.
- **With Docker**, put the new files over the old ones, then type `docker compose up -d --build`.

Your data is brought up to date by itself the first time the new one starts.

## Every setting

Farend reads these when it starts, so start it again after changing one.

| Setting | What it does | If you leave it out |
|---|---|---|
| `FAREND_HOST` | Which address of this computer Farend answers on. `0.0.0.0` means all of them, which lets the whole network in. | `127.0.0.1`: this computer only. In Docker, `0.0.0.0` |
| `FAREND_PORT` | The number after the colon in its address. | `4870` |
| `FAREND_DATA` | The folder everything is kept in. Only one Farend can use a folder at a time. | `data`, in the folder it is started from. In Docker, `/data` |
| `FAREND_ALLOW_PUBLIC` | `1` lets scans look at addresses that belong to the internet. Only do this for networks you look after. | `0`: private addresses only |
| `FAREND_TRUST_PROXY` | `1` if people reach Farend through another web server on this computer or your own network. You can put that server's address here instead, which is stricter. | `0` |

The on-site helper has two:

| Setting | What it does |
|---|---|
| `FAREND_PROBE_TOKEN` | The helper's token, instead of `--token`. |
| `FAREND_ALLOW_PUBLIC` | The same as above, for the helper. |

Where to put them:

| Where | How |
|---|---|
| Windows, in PowerShell | `$env:FAREND_PORT = "8080"; npm start` |
| Windows, in `farend.cmd` | A line such as `set FAREND_PORT=8080` |
| Mac or Linux | `FAREND_PORT=8080 npm start` |
| A systemd service | A line such as `Environment=FAREND_PORT=8080` |
| Docker | Under `environment` in `compose.yaml` |

## Behind another web server, or on the internet

On its own Farend speaks plain HTTP, which is fine on a network you trust. If people will reach it from anywhere else, put a web
server that does HTTPS in front of it, or use a VPN. Never open Farend's own port to the internet.

1. **Make the first account before you connect it to the internet.** After the next step that takes the code Farend prints when it
   starts, even on the computer it runs on.
2. Start Farend with `FAREND_TRUST_PROXY=1`. Then it knows who is really visiting and that they came over HTTPS. Without this,
   one visitor guessing passwords can keep everyone who is on a new browser waiting for a while.
3. Set up the web server to pass on the address people typed (the `Host` header). Farend refuses changes without it.

Give Farend a name of its own, as below, rather than a port on a name that something else uses too. Browsers send a sign-in to
every program at the same name, whatever its port, so one you don't fully trust could borrow yours.

With [Caddy](https://caddyserver.com) this is the whole file, certificate included:

```
farend.example.com {
	reverse_proxy 127.0.0.1:4870
}
```

With nginx, use this inside the `server` block:

```
location / {
    proxy_pass http://127.0.0.1:4870;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 200m;
}
```

With [Tailscale](https://tailscale.com), the devices on your tailnet can open Farend wherever they are, and nobody else can. Leave
`FAREND_HOST` out, so that Tailscale is the only way in, and type this on the computer Farend runs on:

```
tailscale serve --bg --https=8459 http://127.0.0.1:4870
```

It prints the address, such as `https://nas.example.ts.net:8459`, and remembers this when the computer restarts. A port is fine
here, because everything else at that name is on the same computer of yours. Don't use `tailscale funnel`, which lets in the whole
internet.

Last, put the full address, such as `https://farend.example.com`, in Farend's settings, under *Address on QR codes*.
Farend needs a name of its own. It won't work in a folder of another website, such as `example.com/farend`.

## When something is wrong

**It won't start.** The message says why. The usual reasons are another Farend that is still running, or another program using
the same port.

**It says `farend.db` is damaged.** Don't delete anything. [Go back to an earlier day](#go-back-to-an-earlier-day): the damaged
one is kept as well.

**A scan finds only a few things, or strange ones.** Check which network you chose. Farend may be on guest Wi-Fi, on a VPN, or
in Docker without `network_mode: host`.

**A scan says there was more than fits in memory.** Scan fewer addresses at a time. If this computer has memory to spare, you can
let Farend use more: `mem_limit` in `compose.yaml`, or `MemoryMax` in the systemd service.

**A page says something other than Farend answered.** The address goes to a different program, or to a Wi-Fi sign-in page.

**Someone has forgotten their password.** An admin can set a new one in Settings, under *People*. If it is the only admin who
has forgotten, stop Farend, then type this in the folder you start it from, with their address on the end:

```
node dist/farend.mjs --reset-password you@example.com
```

It prints a new password and leaves everything else as it was. Start Farend again and sign in with it. If you don't remember the
address either, leave it out, and Farend says who the admins are.

In Docker, type these instead:

```
docker compose stop
docker compose run --rm farend node /farend/farend.mjs --reset-password you@example.com
docker compose start
```
