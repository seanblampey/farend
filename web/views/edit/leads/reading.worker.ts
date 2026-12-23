// Reads a spreadsheet away from the page, so thousands of rows don't freeze it.
import type { Site } from '../../../../shared/schema.ts';
import { readSheet } from './reading.ts';

self.onmessage = (e: MessageEvent<{ site: Site; text: string }>) => self.postMessage(readSheet(e.data.site, e.data.text));
