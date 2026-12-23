// Tells whoever started a scan how it went, once they have gone on to another page of the site.
import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { say } from '../ui/index.ts';
import { wasStopped } from '../views/network/find/story.ts';
import type { ScanState } from './follow-scan.ts';
import { useSite } from './site.tsx';
import { siteLink, type Section } from './where.ts';

/** null when nobody here is waiting to hear about it, or the page they are on says it already. */
export function newsOf(ended: ScanState['scanEnded'], section: Section): { text: string; isBad: boolean } | null {
  if (!ended?.mine || section === 'network') return null;
  return ended.ok ? { text: `The scan has finished. ${ended.message}`.trim(), isBad: false } : { text: ended.message, isBad: !wasStopped(ended.message) };
}

export function useScanNews(section: Section): void {
  const ended = useSite((x) => x.scanEnded);
  const siteId = useSite((x) => x.site.id);
  const [, go] = useLocation();
  useEffect(() => {
    const news = newsOf(ended, section);
    if (news) say(news.text, { about: 'scan', tone: news.isBad ? 'bad' : 'plain', action: { label: 'Show', run: () => go(siteLink(siteId, 'network')) } });
  }, [ended]);
}
