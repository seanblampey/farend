// The visitor's page when there is no rack to show: what it is called, and that it is called one thing.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Router } from 'wouter';
import { siteOf } from '../../../shared/live/test-kit.ts';
import { slips, words } from '../../../test/slips.ts';
import { SharedPage } from './SharedPage.tsx';

const page = vi.hoisted(() => ({ data: null as unknown, problem: null as unknown }));
vi.mock('./Look.tsx', () => ({ Look: () => null }));
vi.mock('../../app/theme.ts', () => ({ useLightsOff: () => {}, useReducedMotion: () => true }));
vi.mock('../../app/site.tsx', () => ({ SiteProvider: ({ children }: { children: unknown }) => children, useSite: () => null, useSiteStore: () => ({}) }));
vi.mock('../../app/session.tsx', () => ({ SessionProvider: ({ children }: { children: unknown }) => children, asBackendError: (e: unknown) => e, useSession: () => ({ backend: {} }), useLoad: () => page }));
vi.stubGlobal('location', { search: '' }); vi.stubGlobal('history', { state: null });

const titles = (now: Partial<typeof page>): string[] => {
  Object.assign(page, { data: null, problem: null }, now);
  const drawn = renderToStaticMarkup(<Router ssrPath="/s/abc"><SharedPage /></Router>);
  expect(slips(drawn)).toEqual([]);
  return [...drawn.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => words(m[1]).trim());
};

describe('a sign that has no rack to show', () => {
  it('has one title, which says what is the matter', () => {
    expect(titles({ problem: { kind: 'not-found', message: '' } })).toEqual(['This code doesn’t open anything']);
    expect(titles({ problem: { kind: 'offline', message: '' } })).toEqual(['Farend isn’t answering']);
    expect(titles({ problem: { kind: 'broken', message: 'Something went wrong.' } })).toEqual(['The rack didn’t open']);
    expect(titles({ data: { site: siteOf([], { racks: [] }), live: null } })).toEqual(['Nothing here yet']);
  });
  it('has one while it is opening too', () => {
    expect(titles({})).toEqual(['Farend']);
  });
});
