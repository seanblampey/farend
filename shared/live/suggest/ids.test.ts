import { describe, expect, it } from 'vitest';
import { Id } from '../../schema.ts';
import { codeFor, findingId, idFor } from './ids.ts';

describe('ids that stay the same', () => {
  it('gives the same code for the same text and a different one otherwise', () => {
    expect(codeFor('till-3')).toBe(codeFor('till-3'));
    const codes = new Set(Array.from({ length: 20_000 }, (_, i) => codeFor(`host ${i}`)));
    expect(codes.size).toBe(20_000);
    for (const c of [...codes].slice(0, 50)) expect(c).toMatch(/^[2-9a-hjkmnp-tv-z]{14}$/);
  });
  it('makes ids the record accepts, and steps past ones already used', () => {
    const first = idFor('d', '00-00-5e-00-53-26', () => false);
    expect(Id.safeParse(first).success).toBe(true);
    const next = idFor('d', '00-00-5e-00-53-26', (id) => id === first);
    expect(next).not.toBe(first);
    expect(idFor('d', '00-00-5e-00-53-26', (id) => id === first)).toBe(next);
  });
  it('shortens ids that would be too long, without mixing them up', () => {
    expect(findingId('new-device', 'a', 'b')).toBe('new-device:a:b');
    const long = (last: string) => findingId('different-far-end', 'x'.repeat(80), 'y'.repeat(80), last.repeat(80));
    expect(long('a').length).toBeLessThanOrEqual(200);
    expect(long('a')).not.toBe(long('b'));
  });
});
