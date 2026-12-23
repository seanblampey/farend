// Ping through the operating system's own command, because ordinary accounts may not send pings themselves.
import { findCommand, run } from './command.ts';

/** Milliseconds to answer, or null for silence. Never throws. */
export type Ping = (ip: string, timeout: number, signal?: AbortSignal) => Promise<number | null>;

export function pingArgs(platform: string, ip: string, timeout: number): string[] {
  const seconds = String(Math.max(1, Math.ceil(timeout / 1000)));
  if (platform === 'win32') return ['-n', '1', '-w', String(timeout), ip];
  if (platform === 'darwin' || platform === 'freebsd') return ['-n', '-c', '1', '-W', String(timeout), '-t', seconds, ip];
  return ['-n', '-c', '1', '-W', seconds, ip];
}

export function readPing(platform: string, code: number | null, text: string): number | null {
  if (code !== 0) return null;
  // Windows says all is well even when the answer is 'unreachable'. Only a real reply has a TTL, in every language.
  if (platform === 'win32' && !/TTL=\d/i.test(text)) return null;
  const took = /[=<]\s?(\d+(?:[.,]\d+)?)\s?ms/.exec(text);
  return took ? Number(took[1].replace(',', '.')) : null;
}

/** The working ping command, or null when there is none or this account may not use it. */
export async function realPing(platform: string = process.platform): Promise<Ping | null> {
  const file = findCommand('ping', platform);
  if (!file) return null;
  const ping: Ping = async (ip, timeout, signal) => {
    const { code, text } = await run(file, pingArgs(platform, ip, timeout), { timeout: timeout + 1500, signal });
    return readPing(platform, code, text);
  };
  return (await ping('127.0.0.1', 1000)) == null ? null : ping;
}
