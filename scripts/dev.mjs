// Runs the server and the website together while developing.
import { spawn } from 'node:child_process';
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', env: process.env });
const kids = [
  run(process.execPath, ['--watch', '--disable-warning=ExperimentalWarning', 'server/main.ts']),
  run(process.execPath, ['node_modules/vite/bin/vite.js']),
];
const stop = () => { for (const k of kids) k.kill('SIGTERM'); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const k of kids) k.on('exit', stop);
