// Follows a scan from the press of the button to whatever came of it.
import { useEffect, useState } from 'react';
import type { ScanRequest, Stage } from '../../../../shared/schema.ts';
import { asBackendError, useSession } from '../../../app/session.tsx';
import { useSite, useSiteStore } from '../../../app/site.tsx';
import { STAGE_WORDS } from '../../../app/stages.ts';
import { say } from '../../../ui/index.ts';
import { cutShort, wasStopped } from './story.ts';

type Phase = 'never' | 'starting' | 'scanning' | 'failed' | 'done';
const PATIENCE = 15_000; // longer than any scan takes to report for the first time

export function useScanning() {
  const { backend } = useSession();
  const store = useSiteStore();
  const siteId = useSite((x) => x.site.id);
  const last = useSite((x) => x.live.lastScan);
  const reported = useSite((x) => x.scan);
  const ended = useSite((x) => x.scanEnded);
  const asked = useSite((x) => x.scanAsked);
  // The results arrive a moment before word that it has ended. They belong together, so it is over as soon as they are here.
  const scan = reported && reported.id !== last?.id ? reported : null;
  const isRunning = scan !== null;

  const [pressedAt, setPressedAt] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [refusal, setRefusal] = useState('');
  /** The store lets go of the steps when a scan ends, but they show where a failed one got to. */
  const [seen, setSeen] = useState<Stage[]>([]);
  useEffect(() => { if (scan) setSeen(scan.stages); }, [scan]);
  useEffect(() => { if (isRunning) setPressedAt(0); else setStopping(false); }, [isRunning]);

  const start = async (request: ScanRequest): Promise<void> => {
    const now = Date.now();
    setRefusal('');
    setSeen([]);
    setPressedAt(now);
    try {
      await store.getState().startScan(request);
      setTimeout(() => setPressedAt((at) => (at === now ? 0 : at)), PATIENCE);
    } catch (e) {
      setPressedAt(0);
      setRefusal(asBackendError(e).message);
    }
  };
  const stop = async (): Promise<void> => {
    setStopping(true);
    try { await backend.stopScan(siteId); } catch (e) { setStopping(false); say(asBackendError(e).message, { tone: 'bad' }); }
  };

  const isStarting = pressedAt > 0 && !isRunning && !(ended && ended.at >= pressedAt);
  const failure = ended && !ended.ok ? ended.message : '';
  const phase: Phase = isRunning ? 'scanning' : isStarting ? 'starting' : failure ? 'failed' : last ? 'done' : 'never';
  const step = scan?.stages.find((s) => s.state === 'running');
  return {
    phase, start, stop, stopping, refusal, ended, failure,
    /** Whether someone on this page started the one that is running, or has just ended. */
    isMine: asked.length > 0 || ended?.mine === true,
    /** Where it is looking. Until it reports for the first time, that is wherever it was just asked to. */
    targets: scan?.targets ?? asked,
    clearRefusal: () => setRefusal(''),
    wires: scan ? scan.stages : isStarting ? [] : failure && seen.length ? cutShort(seen, wasStopped(failure)) : last?.stages ?? [],
    found: scan?.found ?? 0,
    /** Newest first. */
    names: scan ? [...scan.recent].reverse() : [],
    doing: step ? STAGE_WORDS[step.id].doing : 'Getting ready',
  };
}
