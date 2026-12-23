// What the sample brewery's network "says". STUB: being built.
import { emptyLive } from '../make.ts';
import type { SiteLive } from '../schema.ts';
import { DEMO_SITE_ID } from './site.ts';

/** `now` is an ISO time; everything is dated relative to it, so the sample always looks fresh. */
export function demoLive(_now: string): SiteLive { return emptyLive(DEMO_SITE_ID); }
