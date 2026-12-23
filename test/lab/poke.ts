// Checks the lab itself, with nothing of Farend's: is every device really there, with the hardware address it should have?
//   node test/lab/poke.ts <truth.json>
import { createSocket } from 'node:dgram';
import { readFileSync } from 'node:fs';
import { get } from 'node:http';
import type { Truth } from './check.ts';
import type { Thing } from './things.ts';

const { hosts, things } = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { hosts: Truth['hosts']; things: Thing[] };
const socket = createSocket('udp4').on('error', () => {});
for (const ip of Object.keys(hosts)) { socket.send(Buffer.alloc(0), 9, ip, () => {}); await new Promise((ok) => setTimeout(ok, 5)); }
await new Promise((ok) => setTimeout(ok, 1500));
const table = new Map(readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1).map((l) => l.split(/\s+/)).filter((c) => c[2] === '0x2').map((c) => [c[0], c[3]]));
const bad: string[] = [];
for (const [ip, w] of Object.entries(hosts)) if (w.mac && things.some((t) => t.ip === ip && !t.away) && table.get(ip) !== w.mac) bad.push(`${ip} is ${table.get(ip) ?? 'not there'}, should be ${w.mac}`);
const page = (ip: string, port: number): Promise<string> => new Promise((ok) => {
  get({ host: ip, port, timeout: 2000 }, (r) => { let text = ''; r.on('data', (d) => { text += d; if (text.length > 4000) r.destroy(); }).on('close', () => ok(text)); }).on('error', (e) => ok(e.message)).on('timeout', () => ok('nothing'));
});
for (const t of things.filter((x) => !x.away && !x.deaf)) for (const [port, w] of Object.entries(t.web ?? {})) if (!w.secure && w.title && !w.endless && /^[ -~]+$/.test(w.title) && !(await page(t.ip, Number(port))).includes(w.title)) bad.push(`${t.ip}:${port} should say '${w.title}'`);
console.log(bad.length ? `  the lab is wrong in ${bad.length} places: ${bad.slice(0, 8).join('; ')}` : `  the lab is right: ${table.size} neighbours answered`);
process.exit(bad.length ? 1 : 0);
