// One UDP socket that never throws. Networks are allowed to refuse, and a refused datagram is not our problem.
import { createSocket } from 'node:dgram';
import { inCidr } from '../../shared/addresses.ts';
import { mayTalk } from './doors.ts';
import type { System } from './system.ts';

export const isMulticast = (ip: string): boolean => inCidr(ip, '224.0.0.0/4');

export type Mailbox = {
  /** False when it could not be sent, or must not be. */
  send(message: Buffer, ip: string, port: number): Promise<boolean>;
  close(): Promise<void>;
};

export type MailboxOptions = {
  onMail?: (from: string, data: Buffer) => void;
  /** This computer's address on the network to use. */
  address?: string;
  /** The port to listen on, shared with any other program that is happy to share. Leave out for any free one. */
  port?: number;
  /** Listen to a multicast group as well. */
  join?: string;
  /** How far a message may travel, in routers. Link-local protocols insist on 255. */
  ttl?: number;
};

/** null when the port or address can't be had, which is never fatal: there is always another way to ask. */
export async function openMailbox(system: Pick<System, 'port' | 'home'>, o: MailboxOptions): Promise<Mailbox | null> {
  const everyone = o.port != null; // messages to everyone only reach sockets that listen on every address
  const socket = createSocket({ type: 'udp4', reuseAddr: everyone });
  let closed: Promise<void> | null = null;
  const close = (): Promise<void> => (closed ??= new Promise((ok) => { socket.close(() => ok()); }));
  try {
    await new Promise<void>((ok, no) => {
      socket.once('error', no);
      socket.bind({ port: o.port ?? 0, address: (!everyone && o.address) || system.home || undefined }, () => { socket.off('error', no); ok(); });
    });
    socket.on('error', () => {});
    socket.setBroadcast(true);
    if (o.ttl) { socket.setTTL(o.ttl); socket.setMulticastTTL(o.ttl); }
    if (o.join && o.address && isMulticast(o.join)) socket.addMembership(o.join, o.address);
  } catch {
    socket.on('error', () => {});
    await close();
    return null;
  }
  if (o.onMail) socket.on('message', (data, from) => o.onMail?.(from.address, data));
  return {
    close,
    async send(message, ip, port) {
      if (closed || !mayTalk(port)) return false;
      try {
        // Without this a computer on two networks sends to the group on whichever it likes.
        if (isMulticast(ip) && o.address) socket.setMulticastInterface(o.address);
        return await new Promise<boolean>((ok) => { socket.send(message, system.port(ip, port, 'udp'), ip, (e) => ok(!e)); });
      } catch { return false; }
    },
  };
}
