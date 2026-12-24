import { describe, expect, it } from 'vitest';
import { demoSite } from '../../shared/demo/site.ts';
import { paintOf } from '../../shared/words.ts';
import { length, tightest } from './curve.ts';
import { PATTERN } from './geo/solid.ts';
import { Lead, hang } from './hands.ts';
import { layoutSite } from './layout.ts';
import { Objects } from './objects.ts';
import type { Print } from './print.ts';
import { distance, type V3 } from './vec.ts';

describe('a cable in the hand', () => {
  const from: V3 = [0, 500, 700];
  const apart: V3[] = [[260, 620, 700], [-420, 300, 700], [900, 1100, 700], [110, 500, 700]];
  /** Neighbours in a row, one above the other in the same switch, and the next unit up or down. */
  const close: V3[] = [[17, 500, 700], [0, 486, 700], [0, 514, 700], [40, 500, 700], [0, 455, 700], [0, 590, 700], [30, 410, 700], [60, 410, 700]];
  const ends = (line: V3[], to: V3): void => {
    expect(distance(line[0], from)).toBeLessThan(0.01);
    expect(distance(line[line.length - 1], to)).toBeLessThan(0.01);
  };

  it('runs from the jack to the pointer, and hangs below both when there is room', () => {
    for (const to of apart) {
      const line = hang(from, 1, to, 0);
      ends(line, to);
      expect(Math.min(...line.map((p) => p[1]))).toBeLessThan(Math.min(from[1], to[1]) - 20);
    }
  });
  it('loops out into the room between jacks that are close together', () => {
    for (const to of close) {
      const line = hang(from, 1, to, 1);
      ends(line, to);
      expect(Math.max(...line.map((p) => p[2]))).toBeGreaterThan(from[2] + 45);
    }
  });
  it('comes straight out of a jack before it bends, whichever way the jack looks', () => {
    for (const out of [1, -1] as const) {
      const line = hang(from, out, [260, 620, 700], out);
      const next = line.find((p) => distance(p, from) > 5)!;
      expect(out * (next[2] - from[2])).toBeGreaterThan(4);
      const before = [...line].reverse().find((p) => distance(p, [260, 620, 700]) > 5)!;
      expect(out * (before[2] - 700)).toBeGreaterThan(4);
    }
  });
  it('never kinks, and never hangs in a great loop however far it is pulled', () => {
    for (const to of [...apart, ...close]) for (const end of [0, 1] as const) {
      const line = hang(from, 1, to, end);
      // The lead is 6 mm thick, so a bend of 5 mm to its middle is still a bend and not a fold.
      expect(tightest(line)).toBeGreaterThan(5);
      expect(length(line)).toBeLessThan(distance(from, to) * 1.6 + 160);
    }
  });
});

describe('the lead that is about to go in', () => {
  const site = demoSite();
  const layout = layoutSite(site);
  const pulled = (from: string, to: string, color: string | null) => {
    const lead = new Lead(layout.ports.get(from)!, { site, objects: new Objects() }, color);
    lead.hold(layout.ports.get(to)!);
    const { cable, plugs } = lead.draw({ from: [0, 900, 3000], way: [0, 0, -1] }, null as unknown as Print, 8)!;
    const jacket = [...cable.getAttribute('aCol').array].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join('');
    return { jacket: `#${jacket}${cable.getAttribute('aMat').getZ(0) === PATTERN.rings ? ' with rings' : ''}`, plugs: [...plugs.copies].flatMap(([name, copies]) => copies.map((c) => [name, c.tint])) };
  };
  it('looks the way it will be written down', () => {
    expect(pulled('core/lan-33/front', 'panel-a/p-20/front', '#2e9b57')).toEqual({ jacket: '#2e9b57', plugs: [['plug:rj45', '#2e9b57'], ['plug:rj45', '#2e9b57']] });
    // Nobody can tell what sort of lead goes between two of these, so it keeps the colour that was picked.
    expect(pulled('core/sfp-3/front', 'office-switch/sfp-2/front', '#2e9b57')).toEqual({ jacket: '#2e9b57', plugs: [['plug:dac', '#2e9b57'], ['plug:dac', '#2e9b57']] });
    // Nobody has picked a colour, and it says so before it is let go.
    expect(pulled('core/lan-33/front', 'panel-a/p-20/front', null)).toEqual({ jacket: `${paintOf(null)} with rings`, plugs: [['plug:rj45', paintOf(null)], ['plug:rj45', paintOf(null)]] });
    // Power leads are black, whatever is picked for the others.
    expect(pulled('ups/out-6/front', 'server/psu-1/front', '#2e9b57')).toEqual({ jacket: '#2b3032', plugs: [['plug:power', '#2b3032'], ['plug:power', '#2b3032']] });
  });
});
