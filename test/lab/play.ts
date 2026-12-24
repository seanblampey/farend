// Plays every device on one pretend network. Runs inside the lab, where each device has an address of its own.
//   node test/lab/play.ts <things.json>
// Says 'ready' once everything is listening. When its input closes it prints what it saw as one line of JSON and ends.
import { type RemoteInfo, type Socket as Udp, createSocket } from 'node:dgram';
import { type RequestListener, createServer as createWeb } from 'node:http';
import { createServer as createSecureWeb } from 'node:https';
import { type Server, connect, createServer } from 'node:net';
import { type Answer, decode, encode } from 'dns-packet';
import { selfSigned } from '../../discovery/net/testing/certificate.ts';
import {
  address, announced, mdnsReply, mikrotikReply, netbiosReply, pointer, ubiquitiAddress, ubiquitiReply, upnpDescription, upnpReply, wsdDescription, wsdReply,
} from '../../discovery/net/testing/packets.ts';
import { startSnmp, switchDevice } from '../sim/snmp-switch.ts';
import { startUnifi } from '../sim/unifi-console.ts';
import { readThings, type Seen, type Thing, type Web } from './things.ts';

type Mail = (data: Buffer, from: RemoteInfo, socket: Udp) => void;
type Handler = (data: Buffer) => Buffer[];

const seen: Seen = { requests: [], printed: 0, questions: 0, writes: 0, errors: [] };
const atEnd: (() => void)[] = [];
const FILLER = 'x'.repeat(300);

const listen = (server: Server, ip: string, port: number): Promise<void> => new Promise((ok, no) => {
  server.on('connection', (s) => s.on('error', () => {}));
  server.once('error', (e) => no(new Error(`${ip}:${port} ${e.message}`)));
  server.listen(port, ip, 4096, ok);
});

const hear = (ip: string, port: number, mail: Mail, join?: { group: string; on: string }): Promise<Udp> => new Promise((ok, no) => {
  const s = createSocket({ type: 'udp4', reuseAddr: true });
  s.on('message', (data, from) => mail(data, from, s));
  s.on('error', (e) => no(new Error(`${ip}:${port} udp ${e.message}`)));
  s.bind(port, ip, () => { if (join) s.addMembership(join.group, join.on); ok(s); });
});

const description = ({ port: _p, server: _s, ...rest }: NonNullable<Thing['upnp']>): string => upnpDescription(rest);

const website = (t: Thing, port: number, w: Web): RequestListener => (q, r) => {
  // A key is for the console it was made for. Anyone else who gets it shows up as something other than a plain GET.
  seen.requests.push(`${q.headers['x-api-key'] || q.headers.authorization ? 'WITH A KEY ' : ''}${q.method} ${t.ip}:${port}${q.url}`);
  if (w.never) return;
  if (t.upnp?.port === port && q.url === '/description.xml') { r.end(description(t.upnp)); return; }
  r.writeHead(w.status ?? 200, { ...(w.server ? { server: w.server } : {}), ...w.headers });
  if (w.endless) { const pour = (): void => { while (!r.destroyed && r.write(FILLER.repeat(200))) { /* keep pouring */ } }; r.on('drain', pour); pour(); return; }
  r.end(w.body ?? `<!DOCTYPE html><html><head><title>${w.title ?? ''}</title></head><body>${FILLER}</body></html>`);
};

function mdns(t: Thing): Handler {
  if (t.rubbish) return () => [Buffer.from('000084000001000100000000c00cc00c', 'hex'), Buffer.alloc(9000, 0xc0)];
  const host = `${t.host ?? t.ip.replaceAll('.', '-')}.local`;
  const reverse = `${t.ip.split('.').reverse().join('.')}.in-addr.arpa`;
  const all = (t.mdns ?? []).map((a) => announced({ ...a, host, ip: t.ip }));
  return (data) => {
    const answers: Answer[] = [];
    for (const q of decode(data).questions ?? []) {
      if (q.name === '_services._dns-sd._udp.local') for (const a of t.mdns ?? []) answers.push(pointer(q.name, `${a.type}.local`));
      else if (q.name === reverse && t.host) answers.push(pointer(reverse, host));
      else if (q.name === host) answers.push(address(host, t.ip));
      else for (const records of all) if (records.some((r) => r.name === q.name)) answers.push(...records);
    }
    return answers.length ? [mdnsReply(...answers)] : [];
  };
}

function handlers(t: Thing): [port: number, Handler][] {
  const out: [number, Handler][] = [];
  if (t.mdns || t.host || t.rubbish) out.push([5353, mdns(t)]);
  if (t.netbios) out.push([137, (q) => (q.length === 50 ? [netbiosReply([[t.netbios!, 0], ['WORKGROUP', 0, true], [t.netbios!, 0x20]], t.mac)] : [])]);
  if (t.upnp) out.push([1900, (q) => (String(q).startsWith('M-SEARCH') ? [upnpReply(`http://${t.ip}:${t.upnp!.port}/description.xml`, t.upnp!.server)] : [])]);
  if (t.wsd) out.push([3702, (q) => (String(q).includes('Probe') ? [wsdReply(t.wsd!.types, t.wsd!.computer ? `http://${t.ip}:5357/device/` : '', t.wsd!.scopes, `urn:uuid:00005e00-5300-1000-8000-${t.mac.replaceAll(':', '')}`)] : [])]);
  if (t.ubiquiti) out.push([10_001, (q) => (q[0] === 1 || q[0] === 2 ? [ubiquitiReply(2, [[2, ubiquitiAddress(t.mac, t.ip)], ...t.ubiquiti!])] : [])]);
  if (t.mikrotik) out.push([5678, (q) => (q.equals(Buffer.alloc(4)) ? [mikrotikReply(t.mac, t.mikrotik!)] : [])]);
  return out;
}

/** Everyone who listens on a port, for messages sent to the whole network. */
const everyone = new Map<number, ((data: Buffer, from: RemoteInfo) => void)[]>();
const heard = new Map<string, number>();
/** Hands one message to every device once, however many adapters it came in on. */
const toEveryone = (port: number): Mail => (data, from) => {
  const key = `${port} ${from.address}:${from.port} ${data.toString('base64')}`;
  const now = Date.now();
  if (now - (heard.get(key) ?? 0) < 120) return;
  heard.set(key, now);
  for (const answer of everyone.get(port) ?? []) answer(data, from);
};

/** Carries questions to a listener on this machine and its answers back, so they come from the device's own address. */
async function relay(ip: string, port: number, to: string, toPort: number): Promise<void> {
  const calls = new Map<string, Udp>();
  await hear(ip, port, (data, from, front) => {
    const key = `${from.address}:${from.port}`;
    let call = calls.get(key);
    if (!call) {
      call = createSocket('udp4').on('error', () => {}).on('message', (reply) => front.send(reply, from.port, from.address, () => {}));
      calls.set(key, call);
      setTimeout(() => { calls.get(key)?.close(); calls.delete(key); }, 60_000).unref();
    }
    call.send(data, toPort, to, () => {});
  });
}

/** The same for TCP. */
const passOn = (ip: string, port: number, to: number): Promise<void> =>
  listen(createServer((s) => { const on = connect(to, '127.0.0.1').on('error', () => s.destroy()); s.pipe(on).pipe(s); s.on('close', () => on.destroy()); }), ip, port);

function nameServer(zone: Record<string, string>): Mail {
  const byName = new Map(Object.entries(zone).map(([ip, name]) => [`${ip.split('.').reverse().join('.')}.in-addr.arpa`, name]));
  return (data, from, socket) => {
    const q = decode(data);
    const name = q.questions?.[0]?.name ?? '';
    const found = byName.get(name.toLowerCase());
    socket.send(encode({ type: 'response', id: q.id, flags: 0x0180 | (found ? 0 : 3), questions: q.questions, answers: found ? [pointer(name, found)] : [] }), from.port, from.address, () => {});
  };
}

async function start(t: Thing): Promise<void> {
  for (const [p, w] of Object.entries(t.web ?? {})) {
    const site = website(t, Number(p), w);
    await listen(w.secure ? createSecureWeb(selfSigned(w.certificate ?? 'device'), site) : createWeb(site), t.ip, Number(p));
  }
  if (t.upnp && !t.web?.[t.upnp.port]) await listen(createWeb(website(t, t.upnp.port, { status: 404 })), t.ip, t.upnp.port);
  if (t.wsd?.computer) await listen(createWeb((_q, r) => { r.end(wsdDescription({ computer: t.wsd!.computer })); }), t.ip, 5357);
  for (const [p, words] of Object.entries(t.says ?? {})) await listen(createServer((s) => { s.write(words); }), t.ip, Number(p));
  for (const p of t.open ?? []) await listen(createServer((s) => { s.on('data', (b) => { if (p >= 9100 && p <= 9107) seen.printed += b.length; }); }), t.ip, p);
  for (const p of t.drips ?? []) await listen(createServer((s) => { const drip = setInterval(() => s.write('.'), 200); s.on('close', () => clearInterval(drip)); }), t.ip, p);

  for (const ip of [t.ip, ...t.poses ?? []]) for (const [port, handler] of handlers({ ...t, ip: t.claims ?? ip })) {
    const own = await hear(ip, port, (data, from) => answer(data, from));
    const answer = (data: Buffer, from: RemoteInfo): void => {
      seen.questions++;
      let replies: Buffer[] = [];
      try { replies = handler(data); } catch { return; /* a question it can't read, which real devices ignore */ }
      // Real devices wait a moment so they don't all speak at once.
      for (const r of replies) setTimeout(() => own.send(r, from.port, from.address, () => {}), 5 + Math.random() * 60);
    };
    everyone.set(port, [...(everyone.get(port) ?? []), answer]);
  }
  if (t.snmp) {
    const { box, ...options } = t.snmp;
    const agent = await startSnmp(switchDevice(box), options);
    atEnd.push(() => { seen.writes += agent.writes(); });
    await relay(t.ip, 161, agent.address, agent.port);
  }
  if (t.unifi) {
    const console = await startUnifi(t.unifi);
    atEnd.push(() => { seen.requests.push(...console.asked.map((a) => `${a.method} ${t.ip}:443${a.path}`)); });
    await passOn(t.ip, 443, console.port);
  }
  for (const r of t.relay ?? []) await passOn(t.ip, r.port, r.to);
  if (t.names) await hear(t.ip, 53, nameServer(t.names));
}

const things = readThings(process.argv[2]).filter((t) => !t.away);
for (const t of things) await start(t).catch((e) => seen.errors.push(String(e)));
const first = things.find((t) => !t.deaf);
if (first) {
  for (const [group, port] of [['224.0.0.251', 5353], ['239.255.255.250', 1900], ['239.255.255.250', 3702]] as const) await hear('0.0.0.0', port, toEveryone(port), { group, on: first.ip });
  for (const port of [10_001, 5678]) await hear('0.0.0.0', port, toEveryone(port));
}
console.log('ready');
process.stdin.on('end', () => { for (const f of atEnd) f(); console.log(JSON.stringify(seen)); process.exit(0); }).resume();
