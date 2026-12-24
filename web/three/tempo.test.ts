import { describe, expect, it } from 'vitest';
import { Pace, Ramp, density, inFull, legible } from './tempo.ts';

describe('easing a number', () => {
  it('gets there in the time it was given, and then stops asking to be drawn', () => {
    const r = new Ramp(0);
    r.go(1, 500, 1000);
    expect(r.step(1250)).toBe(true);
    expect(r.value).toBeCloseTo(0.5);
    expect(r.step(1500)).toBe(true);
    expect(r.value).toBe(1);
    expect(r.step(1516)).toBe(false);
  });
  it('turns back from where it is, without a jump', () => {
    const r = new Ramp(0);
    r.go(1, 500, 0);
    r.step(200);
    r.go(0, 500, 200);
    r.step(201);
    expect(r.value).toBeGreaterThan(0.38);
    r.step(400);
    expect(r.value).toBe(0);
  });
});

describe('keeping up', () => {
  it('draws full size on a machine that manages it', () => {
    const p = new Pace();
    for (let i = 0; i < 500; i++) p.note(16.7);
    expect(p.part).toBe(1);
  });
  it('takes no notice of the first few frames, which are slow on every machine', () => {
    const p = new Pace();
    for (let i = 0; i < 10; i++) p.note(80);
    for (let i = 0; i < 30; i++) p.note(16.7);
    expect(p.part).toBe(1);
  });
  it('draws fewer pixels when frames are late, but never a blur', () => {
    const p = new Pace();
    for (let i = 0; i < 24; i++) p.note(33);
    expect(p.part).toBeLessThan(0.9);
    for (let i = 0; i < 500; i++) p.note(60);
    expect(p.part).toBeGreaterThanOrEqual(0.45);
  });
  it('notices when one frame in three is late, and puts up with the odd one', () => {
    const [often, seldom] = [new Pace(), new Pace()];
    for (let i = 0; i < 90; i++) { often.note(i % 3 ? 16.7 : 33.3); seldom.note(i % 10 ? 16.7 : 33.3); }
    expect(often.part).toBeLessThan(0.9);
    expect(seldom.part).toBe(1);
  });
  it('does not swing back and forth', () => {
    const p = new Pace();
    // A machine that manages anything under two thirds of full size.
    let changes = 0;
    for (let i = 0; i < 3000; i++) { const was = p.part; p.note(p.part > 0.66 ? 30 : 16); if (p.part !== was) changes++; }
    expect(p.part).toBeLessThanOrEqual(0.66);
    expect(changes).toBeLessThan(6);
  });
  it('forgets a long pause', () => {
    const p = new Pace();
    for (let i = 0; i < 50; i++) p.note(900);
    expect(p.part).toBe(1);
  });
});

describe('how sharp to draw', () => {
  it('matches the screen, up to twice', () => {
    expect(density(1440, 900, 1, true)).toBe(1);
    expect(density(1440, 900, 2, true)).toBe(2);
    expect(density(390, 760, 3, true)).toBe(2);
    expect(density(390, 760, 3, false)).toBe(2);
  });
  it('holds back on a huge window, sooner in the light version, but never below one dot for each pixel', () => {
    const d = density(2560, 1440, 2, true);
    expect(d).toBeGreaterThan(1.2);
    expect(2560 * 1440 * d * d).toBeLessThan(6.1e6);
    expect(density(1440, 900, 2, false)).toBeLessThan(1.5);
    expect(density(3840, 2160, 1, true)).toBe(1);
    // Zoomed out, the browser itself asks for less.
    expect(density(1440, 900, 0.8, true)).toBe(0.8);
  });
});

describe('how much of each shape to draw', () => {
  it('draws them in full up close and lightly from across the room', () => {
    expect(inFull(4, false)).toBe(true);
    expect(inFull(0.6, true)).toBe(false);
  });
  it('does not flicker between the two when someone hovers about the change', () => {
    let [full, changes] = [false, 0];
    for (let i = 0; i < 200; i++) { const was = full; full = inFull(1.4 + 0.05 * Math.sin(i), full); if (full !== was) changes++; }
    expect(changes).toBeLessThanOrEqual(1);
  });
});

describe('when to unfold the flags on cables', () => {
  it('waits until the words can be read', () => {
    expect(legible(1.5, 1, false)).toBe(false);
    expect(legible(2.6, 1, false)).toBe(true);
    // As many dots on a sharp screen make smaller words, so it has to come closer.
    expect(legible(2.6, 2, false)).toBe(false);
    expect(legible(3.1, 2, false)).toBe(true);
  });
  it('stays as it is on the brink', () => {
    expect(legible(1.95, 1, true)).toBe(true);
    expect(legible(1.95, 1, false)).toBe(false);
  });
});
