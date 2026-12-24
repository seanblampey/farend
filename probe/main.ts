// Runs the on-site helper straight from the source: node probe/main.ts --server … --token …
// People get it as one file instead, which scripts/build-server.mjs makes.
import { start } from './helper.ts';

start(''); // no note in here: this folder belongs to the project
