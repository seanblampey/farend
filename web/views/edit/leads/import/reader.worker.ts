// Unpacks and reads spreadsheets away from the page, so thousands of rows don't freeze it.
import type { Site } from '../../../../../shared/schema.ts';
import type { Answer, Question } from './ask.ts';
import { createReader } from './reader.ts';

const reader = createReader();
let site: Site;
let newest = 0;
const say = (answer: Answer): void => self.postMessage(answer);

self.onmessage = async ({ data }: MessageEvent<Question>) => {
  if ('given' in data) { say({ n: data.n, is: await reader.open(data.given) }); return; }
  if (data.site) site = data.site;
  newest = data.n;
  // Lets in whatever was asked while the last one was being read, because only the newest is of any use.
  await new Promise((go) => { setTimeout(go); });
  if (newest === data.n) say({ n: data.n, is: await reader.read(site, data.sheet, data.options) });
};
