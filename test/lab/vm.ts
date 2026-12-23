// Runs the lab's biggest networks in a virtual machine with a kernel of its own, so that thousands of pretend neighbours
// don't crowd out this computer's real ones. The machine has no network card, sees this computer's files read-only,
// keeps nothing, and is gone when it ends.
//   node test/lab/vm.ts big-office campus [--show]
//
// Needs Linux with KVM, qemu and virtiofsd. No admin rights.
import { type ChildProcess, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { release, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const kernel = `/usr/lib/modules/${release()}/vmlinuz`;
const helper = ['/usr/lib/virtiofsd', '/usr/libexec/virtiofsd'].find(existsSync);
if (!existsSync(kernel) || !helper || !existsSync('/dev/kvm')) { console.error('This needs KVM, qemu, virtiofsd and a kernel at ' + kernel); process.exit(2); }

const work = mkdtempSync(join(tmpdir(), 'farend-vm-'));
const quote = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;
const init = join(work, 'init');
writeFileSync(init, `#!/bin/sh
export PATH=/usr/bin:/usr/sbin:/bin:/sbin HOME=/tmp FAREND_LAB=sealed FAREND_LAB_OWN_KERNEL=1 FAREND_LAB_USER=${process.getuid!()}:${process.getgid!()}
mount -t proc proc /proc; mount -t sysfs sys /sys; mount -t tmpfs tmp /tmp; mount -t tmpfs run /run
mount -t devtmpfs dev /dev 2>/dev/null
echo 3 > /proc/sys/kernel/printk
cd ${quote(fileURLToPath(new URL('../..', import.meta.url)))}
unshare --mount --uts --pid --fork --mount-proc ${quote(process.execPath)} --disable-warning=ExperimentalWarning test/lab/run.ts ${process.argv.slice(2).map(quote).join(' ')} </dev/null >/dev/console 2>&1
echo "lab ended with $?" >/dev/console
echo b > /proc/sysrq-trigger
sleep 60
`);
chmodSync(init, 0o755);

const socket = join(work, 'files.sock');
const kids: ChildProcess[] = [];
const clear = (): void => { for (const k of kids) k.kill('SIGKILL'); rmSync(work, { recursive: true, force: true }); };
process.on('exit', clear);
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(130));

kids.push(spawn(helper, ['--shared-dir', '/', '--socket-path', socket, '--sandbox', 'none', '--readonly', '--cache', 'always', '--log-level', 'error'], { stdio: ['ignore', 'ignore', 'inherit'] }));
for (let i = 0; i < 50 && !existsSync(socket); i++) await new Promise((ok) => setTimeout(ok, 100));

const vm = spawn('qemu-system-x86_64', [
  '-enable-kvm', '-cpu', 'host', '-smp', '4', '-m', '4G', '-nodefaults', '-no-reboot', '-nic', 'none', '-display', 'none', '-serial', 'stdio',
  '-object', 'memory-backend-memfd,id=mem,size=4G,share=on', '-numa', 'node,memdev=mem',
  '-chardev', `socket,id=files,path=${socket}`, '-device', 'vhost-user-fs-pci,chardev=files,tag=files',
  '-kernel', kernel, '-append', `root=files rootfstype=virtiofs ro console=ttyS0 quiet loglevel=3 panic=-1 init=${init}`,
], { stdio: ['ignore', 'pipe', 'inherit'] });
kids.push(vm);
let code = 1;
for await (const line of createInterface({ input: vm.stdout! })) {
  const end = line.match(/lab ended with (\d+)/);
  if (end) code = Number(end[1]); else console.log(line.replace(/\r/g, ''));
}
process.exit(code);
