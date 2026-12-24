// One careful conversation with one device over SNMP. It only ever asks; there is no way to change anything from here.
import dgram, { type Socket } from 'node:dgram';
import { isIPv6 } from 'node:net';
import snmp, { type Session, type SocketMaker, type Varbind } from 'net-snmp';
import './des.ts';

export type Login =
  | { kind: 'community'; version: 'v1' | 'v2c'; community: string }
  | {
    kind: 'v3'; user: string;
    auth: 'none' | 'md5' | 'sha' | 'sha256' | 'sha512'; authKey: string;
    /** There are two ways to stretch a short key for AES-256. Most makers use Reeder's; a few use Blumenthal's. */
    priv: 'none' | 'des' | 'aes' | 'aes256' | 'aes256-blumenthal'; privKey: string;
  };

export type Value = number | string | Buffer;
export type Cell = { oid: string; value: Value | null };

/**
 * 'silent': no answer. 'refused': it answered but not to this login. 'failed': it could not answer this question.
 * 'flood': it sent more than a switch has to say, so we stopped listening. 'stopped': we hung up.
 */
export type Trouble = 'silent' | 'refused' | 'failed' | 'flood' | 'stopped';
/** Never carries the original error: those can hold the login. */
export class SnmpProblem extends Error {
  readonly trouble: Trouble;
  constructor(trouble: Trouble) { super(trouble); this.trouble = trouble; }
}

export type DeviceOptions = {
  port?: number;
  /** Milliseconds to wait for one answer. */
  timeout?: number;
  retries?: number;
  /** Milliseconds to spend on this device altogether. */
  patience?: number;
  context?: string;
  signal?: AbortSignal;
};

/** Rows to ask for at once. Fits in one packet for the tables we read. */
const MOST_ROWS = 24;
const FEWER_ROWS = 8;
/** Each try waits this much longer than the last. */
const BACKOFF = 1.5;

// Anything on the network can answer us, and may lie. What it says has to be small enough to keep, whatever it is.
/** Bytes to take from one device altogether. The biggest switch, with every table full, has less than this to say. */
const MOST_BYTES = 16 * 1024 * 1024;
/** Nothing we read is longer than this many bytes, so the rest of a value isn't kept. */
const LONGEST_VALUE = 2048;
/** The address of anything has 128 numbers in it at most, and those in the tables we read are short. */
const LONGEST_OID = 512;

/** Some people move SNMP to another port, and the pretend switches in test/sim can't use 161. */
const usualPort = (): number => Number(process.env.FAREND_SNMP_PORT) || 161;

/** net-snmp reads replies without a safety net, so one hostile packet could stop the whole program. Here it is ignored like a lost one. */
const carefulSockets = (isWelcome: (bytes: number) => boolean): SocketMaker => ({
  createSocket(type) {
    const socket = dgram.createSocket(type);
    const on = socket.on.bind(socket) as (event: string, listener: (...args: unknown[]) => void) => Socket;
    socket.on = ((event: string, listener: (...args: unknown[]) => void) => on(event, event !== 'message' ? listener : (...args) => {
      if (!isWelcome((args[0] as Buffer).length)) return;
      try { listener(...args); } catch { /* the question times out instead */ }
    })) as Socket['on'];
    return socket;
  },
});

function open(address: string, login: Login, o: DeviceOptions, isWelcome: (bytes: number) => boolean): Session {
  const options = {
    port: o.port ?? usualPort(), timeout: o.timeout ?? 2000, retries: o.retries ?? 1, backoff: BACKOFF,
    transport: isIPv6(address) ? 'udp6' as const : 'udp4' as const, dgramModule: carefulSockets(isWelcome), context: o.context,
  };
  if (login.kind === 'community') {
    return snmp.createSession(address, login.community, { ...options, version: login.version === 'v1' ? snmp.Version1 : snmp.Version2c });
  }
  const { noAuthNoPriv, authNoPriv, authPriv } = snmp.SecurityLevel;
  const priv = { none: 'none', des: 'des', aes: 'aes', aes256: 'aes256r', 'aes256-blumenthal': 'aes256b' }[login.priv];
  return snmp.createV3Session(address, {
    name: login.user,
    level: login.auth === 'none' ? noAuthNoPriv : login.priv === 'none' ? authNoPriv : authPriv,
    authProtocol: snmp.AuthProtocols[login.auth], authKey: login.authKey,
    privProtocol: snmp.PrivProtocols[priv], privKey: login.privKey,
  }, options);
}

function plain({ type, value }: Varbind): Value | null {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return value.length > LONGEST_OID ? null : value; // where something else is
  if (!Buffer.isBuffer(value)) return null; // missing, or cut short
  if (type === snmp.ObjectType.Counter64) return [...value.subarray(-8)].reduce((n, b) => n * 256 + b, 0);
  return Buffer.from(value.subarray(0, LONGEST_VALUE)); // a copy, as this one is a window on the whole packet and would keep all of it
}

export class Device {
  readonly address: string;
  readonly login: Login;
  readonly #options: DeviceOptions;
  readonly #session: Session;
  readonly #giveUpAt: number;
  readonly #longest: number;
  readonly #waiting = new Set<(problem: SnmpProblem) => void>();
  /** Bytes we will still take from it, over every conversation with it. */
  readonly #room: { left: number };
  #rows: number;
  #closed = false;
  /** It answered at first and then stopped altogether. */
  lost = false;

  constructor(address: string, login: Login, options: DeviceOptions = {}, room = { left: MOST_BYTES }) {
    this.address = address;
    this.#room = room;
    this.login = login;
    this.#options = options;
    this.#giveUpAt = Date.now() + (options.patience ?? 60_000);
    // As long as net-snmp could take over all its tries, and a bit. Version 3 says hello and sets its clock first.
    const tries = (BACKOFF ** ((options.retries ?? 1) + 1) - 1) / (BACKOFF - 1);
    this.#longest = (options.timeout ?? 2000) * tries * (login.kind === 'v3' ? 3 : 1) + 250;
    this.#rows = login.kind === 'community' && login.version === 'v1' ? 1 : MOST_ROWS; // version 1 can only step one at a time
    this.#session = open(address, login, options, (bytes) => this.#hasRoomFor(bytes));
    this.#session.on('error', () => { /* a reply that made no sense: the question times out instead */ });
  }

  /** It sent more than any switch has to say, so we stopped listening. */
  get tooMuch(): boolean { return this.#room.left < 0; }
  /** True when there is no point asking for more: it took too long, stopped answering, or said too much. */
  get done(): boolean { return this.lost || this.tooMuch || this.#closed || Date.now() > this.#giveUpAt; }

  #hasRoomFor(bytes: number): boolean {
    this.#room.left -= bytes;
    if (this.tooMuch) for (const giveUp of this.#waiting) giveUp(new SnmpProblem('flood'));
    return !this.tooMuch;
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    for (const giveUp of this.#waiting) giveUp(new SnmpProblem('stopped'));
    this.#session.close();
  }

  /** The same device seen from inside one VLAN. Cisco keeps a separate table of learned addresses for each. */
  inVlan(vlan: number): Device {
    const patience = Math.max(0, this.#giveUpAt - Date.now());
    if (this.login.kind === 'v3') return new Device(this.address, this.login, { ...this.#options, patience, context: `vlan-${vlan}` }, this.#room);
    return new Device(this.address, { ...this.login, community: `${this.login.community}@${vlan}` }, { ...this.#options, patience }, this.#room);
  }

  /** Reads single values. Ones the device doesn't have are left out. */
  async get(oids: string[]): Promise<Map<string, Value>> {
    const found = new Map<string, Value>();
    const ask = async (some: string[]): Promise<void> => {
      for (const v of await this.#ask<Varbind[]>((done) => this.#session.get(some, done))) {
        const value = plain(v);
        if (value !== null) found.set(v.oid, value);
      }
    };
    try { await ask(oids); } catch (e) {
      // Version 1 refuses the whole question when one part of it is missing, so ask for the parts one by one.
      if (!isTrouble(e, 'failed')) throw e;
      if (oids.length > 1) for (const oid of oids) await ask([oid]).catch((e2: unknown) => { if (!isTrouble(e2, 'failed')) throw e2; });
    }
    return found;
  }

  /** The next rows after an address, in the device's own order. An empty list means there are no more. */
  async after(oid: string): Promise<Cell[]> {
    let checked = false;
    if (this.#rows > 1) {
      try {
        const [list = []] = await this.#ask<Varbind[][]>((done) => this.#session.getBulk([oid], 0, this.#rows, done));
        return cells(list.slice(0, this.#rows));
      } catch (e) {
        if (isTrouble(e, 'silent')) { await this.#stillThere(); checked = true; } else if (!isTrouble(e, 'failed')) throw e;
      }
    }
    try {
      const list = cells(await this.#ask<Varbind[]>((done) => this.#session.getNext([oid], done)));
      // It can answer this one, so the big question was the trouble. Some devices choke on those, or never learned them.
      this.#rows = this.#rows > FEWER_ROWS ? FEWER_ROWS : 1;
      return list;
    } catch (e) {
      if (isTrouble(e, 'failed')) return []; // how version 1, and a few broken devices, say 'that was the last one'
      if (isTrouble(e, 'silent') && !checked) await this.#stillThere();
      throw e;
    }
  }

  /** Some devices go quiet only when asked about one thing. Others really have gone, and asking on would waste minutes. */
  async #stillThere(): Promise<void> {
    try { await this.#ask((done) => this.#session.get(['1.3.6.1.2.1.1.2.0'], done)); } catch (e) {
      if (!isTrouble(e, 'silent')) return;
      this.lost = true;
      throw e;
    }
  }

  #ask<T>(send: (done: (error: Error | null, answer: T) => void) => void): Promise<T> {
    return new Promise((resolve, reject) => {
      const over = this.#closed ? 'stopped' : this.tooMuch ? 'flood' : this.lost ? 'silent' : null;
      if (over) { reject(new SnmpProblem(over)); return; }
      const settle = (): void => { clearTimeout(timer); this.#waiting.delete(giveUp); };
      const giveUp = (problem: SnmpProblem): void => { settle(); reject(problem); };
      // A hostile reply can make net-snmp forget the question, and then its own timer never goes off.
      const timer = setTimeout(() => giveUp(new SnmpProblem('silent')), this.#longest);
      this.#waiting.add(giveUp);
      send((error, answer) => {
        if (error) giveUp(new SnmpProblem(this.#troubleWith(error))); else { settle(); resolve(answer); }
      });
    });
  }

  #troubleWith(error: Error): Trouble {
    if (this.#closed) return 'stopped';
    const { EAuthFailure, ECouldNotDecrypt } = snmp.ResponseInvalidCode;
    if (error instanceof snmp.ResponseInvalidError) return error.code === EAuthFailure || error.code === ECouldNotDecrypt ? 'refused' : 'failed';
    if (error instanceof snmp.RequestFailedError) return error.status === snmp.ErrorStatus.NoAccess || error.status === snmp.ErrorStatus.AuthorizationError ? 'refused' : 'failed';
    // With version 3 a device says hello before it checks the login. Many say nothing at all when the login is wrong.
    return this.login.kind === 'v3' && 'msgSecurityParameters' in this.#session ? 'refused' : 'silent';
  }
}

export const isTrouble = (e: unknown, trouble: Trouble): boolean => e instanceof SnmpProblem && e.trouble === trouble;

const cells = (list: Varbind[]): Cell[] => {
  const { NoSuchObject, NoSuchInstance, EndOfMibView } = snmp.ObjectType;
  const end = list.findIndex((v) => v.type === EndOfMibView || v.type === NoSuchObject || v.type === NoSuchInstance || v.oid.length > LONGEST_OID);
  return (end < 0 ? list : list.slice(0, end)).map((v) => ({ oid: v.oid, value: plain(v) }));
};

/** Opens a conversation, and always hangs up afterwards, whatever happens. */
export async function withDevice<T>(address: string, login: Login, options: DeviceOptions, work: (device: Device) => Promise<T>): Promise<T> {
  options.signal?.throwIfAborted();
  const device = new Device(address, login, options);
  const stop = (): void => device.close();
  options.signal?.addEventListener('abort', stop, { once: true });
  try { return await work(device); } catch (e) {
    options.signal?.throwIfAborted();
    throw e;
  } finally {
    options.signal?.removeEventListener('abort', stop);
    device.close();
  }
}
