// Runs the few system commands the scanner needs. Nothing here goes through a shell.
import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { posix, win32 } from 'node:path';

const canRun = (path: string): boolean => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };

/** Where a command lives, or null. Ordinary accounts often lack the sbin folders where 'arp' and 'netstat' are, so look there too. */
export function findCommand(name: string, platform: string = process.platform, env: NodeJS.ProcessEnv = process.env, exists = canRun): string | null {
  const windows = platform === 'win32';
  const onPath = (env.PATH ?? env.Path ?? '').split(windows ? ';' : ':').filter(Boolean);
  // On Windows the real one comes first, so a stray ping.exe in some folder is never run instead.
  const folders = windows
    ? [win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32'), ...onPath]
    : [...onPath, '/usr/sbin', '/sbin', '/usr/local/sbin', '/usr/bin', '/bin'];
  return folders.map((f) => (windows ? win32.join(f, `${name}.exe`) : posix.join(f, name))).find(exists) ?? null;
}

export type Ran = { /** null when it could not run, took too long or was stopped. */ code: number | null; text: string };

export function run(file: string, args: string[], o: { timeout?: number; signal?: AbortSignal; limit?: number } = {}): Promise<Ran> {
  const { timeout = 5000, signal, limit = 4_000_000 } = o;
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ code: null, text: '' });
    // Plain English output wherever the command can be told to.
    const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, env: { ...process.env, LC_ALL: 'C', LANG: 'C', LANGUAGE: 'C' } });
    const parts: Buffer[] = [];
    let size = 0;
    const kill = (): void => { child.kill('SIGKILL'); };
    const timer = setTimeout(kill, timeout);
    signal?.addEventListener('abort', kill, { once: true });
    const finish = (code: number | null): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', kill);
      resolve({ code, text: Buffer.concat(parts).toString('latin1') }); // only ever read by shape, so any code page will do
    };
    child.stdout.on('data', (d: Buffer) => { size += d.length; if (size > limit) kill(); else parts.push(d); });
    child.on('error', () => { if (child.pid == null) finish(null); });
    child.on('close', finish);
  });
}
