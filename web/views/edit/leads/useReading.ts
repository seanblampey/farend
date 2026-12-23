import { useEffect, useState } from 'react';
import type { Site } from '../../../../shared/schema.ts';
import { readInBackground } from './ask-worker.ts';
import type { Reading } from './reading.ts';

export type Sheet = { /** What to call it: a file name, or 'Pasted rows'. */ name: string; text: string };

/** Reads a sheet against the record as it is now, and again whenever the record changes. `busy` means `reading` is missing or out of date. */
export function useReading(site: Site, sheet: Sheet | null): { reading: Reading | null; busy: boolean; broke: boolean } {
  const [got, setGot] = useState<{ site: Site; sheet: Sheet; reading: Reading | null } | null>(null);
  useEffect(() => {
    if (!sheet) return;
    const stop = new AbortController();
    readInBackground(site, sheet.text, stop.signal).then((reading) => setGot({ site, sheet, reading }), () => setGot({ site, sheet, reading: null }));
    return () => stop.abort();
  }, [site, sheet]);
  const mine = sheet && got?.sheet === sheet ? got : null;
  return { reading: mine?.reading ?? null, busy: !!sheet && mine?.site !== site, broke: !!mine && !mine.reading };
}
