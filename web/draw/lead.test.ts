import { describe, expect, it } from 'vitest';
import { JACKETS } from '../../shared/words.ts';
import { leadStyle, plugOf } from './lead.ts';

describe('drawing a lead', () => {
  it('fills the socket of any lead there is, even one whose colour nobody has said', () => {
    expect([plugOf(undefined), plugOf(null)]).toEqual([null, null]);
    expect(plugOf({ color: '#2563c9' })).toBe('#2563c9');
    expect(plugOf({ color: null })).toMatch(/^#[0-9a-f]{6}$/);
    expect(JACKETS.map((j) => j.hex)).not.toContain(plugOf({ color: null }));
  });
  it('puts rings round one of no known colour, and round no other', () => {
    expect(leadStyle(null)).toMatchObject({ '--c': plugOf({ color: null }), '--rings': expect.stringContaining('repeating-linear-gradient') });
    for (const { hex } of JACKETS) expect(leadStyle(hex)).toEqual({ '--c': hex });
  });
});
