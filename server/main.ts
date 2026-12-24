// Starts Farend. Settings come from the environment: see docs/RUNNING.md.
import { createApp } from './app.ts';
import { StartProblem, checkNode, readConfig, type Config } from './config.ts';
import { hello } from './hello.ts';
import { resetPassword } from './reset-password.ts';
import { restore } from './restore.ts';

// Node calls its built-in database experimental each time it starts, which only worries people. Every other warning still shows.
process.removeAllListeners('warning');
process.on('warning', (w) => { if (w.name !== 'ExperimentalWarning') console.error(w.stack ?? w.message); });

// The window it was started from may be closed, or the log may be on a full disk. That isn't worth stopping for.
for (const out of [process.stdout, process.stderr]) out.on('error', () => {});

const log = (line: string): void => console.error(`${new Date().toISOString().slice(0, 19).replace('T', ' ')} ${line}`);

/** Says why the door would not open in words that lead to a fix. */
function whyNotListening(e: NodeJS.ErrnoException, { host, port }: Config): unknown {
  switch (e.code) {
    case 'EADDRINUSE': return new StartProblem(`Something is already using port ${port}. It may be another Farend. Stop that first, or choose another port with FAREND_PORT.`);
    case 'EACCES': return new StartProblem(`This account isn’t allowed to use port ${port}. Choose one above 1023 with FAREND_PORT.`);
    case 'EADDRNOTAVAIL': case 'ENOTFOUND': case 'EAI_AGAIN':
      return new StartProblem(`This computer doesn’t have the address “${host}”. Set FAREND_HOST to 0.0.0.0 to let every device in, or leave it out for this computer only.`);
    default: return e;
  }
}

async function start(): Promise<void> {
  checkNode();
  const config = readConfig(process.env, process.cwd());
  const [option, value = ''] = process.argv.slice(2);
  if (option === '--reset-password') { console.log(await resetPassword(config.dataDir, value)); return; }
  if (option === '--restore') { console.log(restore(config.dataDir, value)); return; }
  if (option) throw new StartProblem(`It doesn’t know “${option}”. The options are --reset-password with an email address, and --restore with the name of a copy to go back to. Everything else is set as docs/RUNNING.md describes.`);
  const app = await createApp({ ...config, log });
  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (e) {
    await app.close();
    throw whyNotListening(e as NodeJS.ErrnoException, config);
  }
  console.log(hello({ ...config, addresses: app.farend.addresses(), setupCode: app.farend.setupCode() }));

  let stopping = false;
  const stop = (): void => {
    if (stopping) process.exit(1); // asked twice, so they mean it
    stopping = true;
    setTimeout(() => process.exit(1), 8000).unref();
    app.close().then(() => process.exit(0), (e: unknown) => { log(`Farend didn’t stop cleanly: ${String(e)}`); process.exit(1); });
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  if (process.platform === 'win32') process.on('SIGHUP', stop); // someone closed its window

  // The last resort. One request that goes wrong in a way nobody thought of shouldn't close Farend for everyone. Whatever is saved is safe either way.
  process.on('uncaughtException', (e) => log(`Something unexpected went wrong. Farend is still running. ${e instanceof Error ? e.stack : String(e)}`));
}

start().catch((e: unknown) => {
  const option = process.argv[2];
  const doing = option === '--reset-password' ? 'The password is still the same.' : option === '--restore' ? 'Nothing was changed.' : 'Farend can’t start.';
  console.error(e instanceof StartProblem ? `\n${doing} ${e.message}\n` : e);
  process.exit(1);
});
