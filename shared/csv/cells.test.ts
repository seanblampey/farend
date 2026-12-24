import { describe, expect, it } from 'vitest';
import { empty, load } from './test-kit.ts';

describe('what people write in a cell', () => {
  it('reads a speed the way it was meant', () => {
    const speed = (cell: string, heading = 'Speed'): number | null => load(empty, `Device,Port,Far end,${heading}\nSW1,1,Laptop,${cell}`).site.cables[0].speed;
    expect(Object.fromEntries(['10/100/1000', '10/100', '100/1000', '10 / 100 / 1000 Mbps', '10/100/1000BASE-T', '1/10', '1/2.5/5/10G', '10/25G'].map((s) => [s, speed(s)]))).toEqual({
      '10/100/1000': 1000, '10/100': 100, '100/1000': 1000, '10 / 100 / 1000 Mbps': 1000, '10/100/1000BASE-T': 1000, '1/10': 10_000, '1/2.5/5/10G': 10_000, '10/25G': 25_000,
    });
    expect(Object.fromEntries(['1', '2.5', '10G', '10GBASE-T', '10BASE-T', '100BASE-TX', '1000BASE-T', '1 Gb', '100M', 'Gigabit', 'gig', '40 Gbps', 'Fast'].map((s) => [s, speed(s)]))).toEqual({
      1: 1000, 2.5: 2500, '10G': 10_000, '10GBASE-T': 10_000, '10BASE-T': 10, '100BASE-TX': 100, '1000BASE-T': 1000, '1 Gb': 1000, '100M': 100, Gigabit: 1000, gig: 1000, '40 Gbps': 40_000, Fast: null,
    });
    expect([speed('10', 'Speed (Mbps)'), speed('10', 'Speed (Gb/s)')]).toEqual([10, 10_000]);
  });
});
