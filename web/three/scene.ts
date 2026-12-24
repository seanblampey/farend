// The 3D rack. Pages ask for things through the RackScene this returns; everything asked for is noted down and carried out
// together just before the next picture is drawn, so nothing flashes and the order of the asking doesn't matter.
import type { Site, SiteLive } from '../../shared/schema.ts';
import { buildSite, type Built } from './build.ts';
import { Rig, samePad } from './camera.ts';
import { listen, type Hands, type Spot } from './controls.ts';
import type { Walk } from './follow.ts';
import { between, focal, limitsFor, poseFor, project, sight, clearArea, ease, type Pad, type Pose } from './frame.ts';
import { Grip } from './grip.ts';
import { shine } from './lamps.ts';
import * as looks from './looks.ts';
import { ROOM, mixLook, type RoomLook, type Theme } from './palette.ts';
import { jackNear, pickAt, spotOf, spotUnder, type Aim, type Things } from './pick.ts';
import { fontReady } from './print.ts';
import { STREAK } from './night.ts';
import { Ramp } from './tempo.ts';
import type { CreateScene, Events3D, Pick3D, RackScene, SceneOptions, View3D } from './types.ts';
import { clamp } from './vec.ts';
import { Viewer, contextFor, weak } from './viewer.ts';

const LIGHTS_MS = 750;
const THEME_MS = 260;
const FLAGS_MS = 220;
/** Drawing in a followed run takes about this long, a little more for a long one. */
const DRAW_IN = { least: 700, most: 1300, speed: 4.2 };
const NO_PAD: Pad = { top: 0, right: 0, bottom: 0, left: 0 };

const samePick = (a: Pick3D | null, b: Pick3D | null): boolean => a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));
const sameList = (a: string[] | null, b: string[] | null): boolean => a === b || (a !== null && b !== null && a.length === b.length && a.every((x, i) => x === b[i]));

class Rack3D implements RackScene {
  private canvas: HTMLCanvasElement;
  private viewer: Viewer;
  private still: boolean;
  private ears: { [K in keyof Events3D]?: Set<(value: Events3D[K]) => void> } = {};
  private hands: { cancel(): void; stop(): void } | null = null;
  private watcher: IntersectionObserver | null = null;
  private onScreen = true;
  private over = false;
  private fonts = false;
  private shown = false;
  private raf = 0;
  private last = 0;

  /* what the page has asked for */
  private site: Site | null = null;
  private rackIds: string[] | undefined;
  private live: SiteLive | null = null;
  private theme: Theme = 'light';
  private pad: Pad = NO_PAD;
  private view: View3D = { type: 'home' };
  private along: { from: View3D; to: View3D; t: number } | null = null;
  private mode: 'look' | 'edit' | 'connect' = 'look';
  private followed: string[] | null = null;
  private picked: Pick3D | null = null;
  /* what of that still has to be carried out */
  private due = { site: false, live: false, look: true, view: 'no' as 'no' | 'go' | 'jump', pad: false, follow: false, marks: false };

  /* how things are right now */
  private built: Built | null = null;
  private rig: Rig | null = null;
  /** Where the camera was for the last picture. */
  private framed: { pose: Pose; pad: Pad } | null = null;
  private night = new Ramp(0);
  private paint: { from: RoomLook; now: RoomLook; to: RoomLook; t: Ramp };
  private run: Walk | null = null;
  private reach = new Ramp(1);
  /** The flags on the cables unfold together, once they can be read. */
  private flags = new Ramp(0);
  /** The page is drawing the run in itself, as it scrolls. */
  private drawn: number | null = null;
  private pointer: Spot | null = null;
  private pointed = false;
  private hovered: Pick3D | null = null;
  private outlines = new looks.Outlines();
  private grip: Grip;
  private dirty = true;

  constructor(o: SceneOptions) {
    const gl = contextFor(o.canvas);
    this.canvas = o.canvas;
    this.still = o.reducedMotion;
    this.viewer = new Viewer(o.canvas, gl, { high: (o.quality ?? (weak(gl) ? 'low' : 'high')) === 'high', transparent: o.transparent ?? false });
    this.grip = new Grip(this.viewer, (event, value) => this.say(event, value), () => this.outline());
    this.paint = { from: ROOM.light, now: ROOM.light, to: ROOM.light, t: new Ramp(1) };
    o.canvas.addEventListener('webglcontextlost', this.lost);
    if (!o.passive) this.hands = listen(o.canvas, this.handlers());
    if (typeof IntersectionObserver !== 'undefined') {
      this.watcher = new IntersectionObserver((seen) => { this.onScreen = seen[seen.length - 1].isIntersecting; if (this.onScreen) this.ask(); });
      this.watcher.observe(o.canvas);
    }
    this.viewer.fit(o.canvas.clientWidth, o.canvas.clientHeight);
    void fontReady().then(() => { this.fonts = true; this.ask(); });
  }

  /* ---- what pages can ask for ---- */

  setSite(site: Site, rackIds?: string[]): void {
    if (site === this.site && (rackIds?.join() ?? null) === (this.rackIds?.join() ?? null)) return;
    if (this.site && (rackIds?.join() ?? null) !== (this.rackIds?.join() ?? null)) this.due.view = this.due.view === 'jump' ? 'jump' : 'go';
    this.site = site; this.rackIds = rackIds;
    this.due.site = true;
    this.ask();
  }
  setLive(live: SiteLive | null): void { if (live === this.live) return; this.live = live; this.due.live = true; this.ask(); }
  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.due.live = true; this.due.look = true;
    this.ask();
  }
  setLights(on: boolean, instant = false): void {
    const to = on ? 0 : 1;
    if (instant || !this.shown) this.night.jump(to); else this.night.go(to, this.still ? 180 : LIGHTS_MS, performance.now());
    this.dirty = this.pointed = true;
    this.ask();
  }
  setLightsMix(mix: number): void { this.night.jump(clamp(mix, 0, 1)); this.dirty = true; this.ask(); }
  setView(view: View3D, instant = false): void { this.view = view; this.along = null; this.due.view = instant || this.due.view === 'jump' ? 'jump' : 'go'; this.ask(); }
  setViewBetween(from: View3D, to: View3D, t: number): void { this.along = { from, to, t: clamp(t, 0, 1) }; this.view = t < 0.5 ? from : to; this.due.view = 'go'; this.ask(); }
  follow(cableIds: string[] | null): void {
    const ids = cableIds?.length ? cableIds : null;
    if (sameList(ids, this.followed)) return;
    this.followed = ids;
    if (!ids) this.drawn = null;
    this.due.follow = true;
    this.ask();
  }
  setFollowProgress(t: number): void { this.drawn = clamp(t, 0, 1); this.reach.jump(this.drawn); this.dirty = true; this.ask(); }
  select(pick: Pick3D | null): void { if (samePick(pick, this.picked)) return; this.picked = pick; this.due.marks = true; this.ask(); }
  setMode(mode: 'look' | 'edit' | 'connect', lead?: string | null): void {
    if (lead !== undefined) this.grip.color = lead;
    if (mode === this.mode) return;
    this.hands?.cancel();
    this.mode = mode; this.pointed = true;
    this.ask();
  }
  setPadding(p: Pad): void { if (samePad(p, this.pad)) return; this.pad = { ...p }; this.due.pad = true; this.ask(); }
  on<K extends keyof Events3D>(event: K, fn: (value: Events3D[K]) => void): () => void {
    const set = (this.ears[event] ??= new Set() as never) as Set<(value: Events3D[K]) => void>;
    set.add(fn);
    return () => set.delete(fn);
  }
  locate(pick: Pick3D): { x: number; y: number } | null {
    this.catchUp(performance.now());
    if (!this.built || !this.rig) return null;
    const spot = spotOf(pick, this.built.layout, this.built.routes.byId);
    const at = spot && project(spot, this.rig.pose, this.viewer.size, this.rig.pad);
    return at && { x: at.x, y: at.y };
  }
  async picture(width: number, height: number): Promise<Blob> {
    this.catchUp(performance.now());
    const { built, rig, viewer } = this;
    if (!built || !rig) throw new Error('There is nothing to take a picture of yet.');
    const size = { w: width, h: height };
    let pose = rig.steered || this.along ? null : poseFor(this.view, built.layout, size, NO_PAD, built.angle, built.lead);
    if (!pose) {
      // Keep whatever is in the clear part of the screen in the picture, whatever shape the picture is.
      const area = clearArea(viewer.size, rig.pad);
      const k = focal(rig.pose.fov, viewer.size) * Math.min(width / area.w, height / area.h);
      pose = { ...rig.pose, fov: 2 * Math.atan(height / 2 / k) };
    }
    const picture = viewer.picture({ pose, pad: NO_PAD, night: this.dark, still: true, marks: false, run: this.run !== null, flags: Number(viewer.legible(pose, false, size, 1)) }, width, height);
    this.dirty = true;
    this.ask();
    return picture;
  }
  resize(): void {
    if (this.over || !this.viewer.fit(this.canvas.clientWidth, this.canvas.clientHeight)) return;
    this.dirty = true;
    this.fitted = false;
    // Changing the size wipes the canvas, so it is drawn again before the browser can show the gap.
    if (this.shown) { cancelAnimationFrame(this.raf); this.raf = 0; this.tick(performance.now()); } else this.ask();
  }
  private fitted = true;
  dispose(): void {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.watcher?.disconnect();
    this.hands?.stop();
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    this.ears = {};
    this.built?.objects.dispose();
    this.viewer.dispose();
  }

  /* ---- drawing ---- */

  private say<K extends keyof Events3D>(event: K, value: Events3D[K]): void { for (const fn of [...(this.ears[event] ?? [])]) fn(value); }
  private lost = (): void => { if (this.over) return; this.over = true; cancelAnimationFrame(this.raf); this.say('lost', null); };
  /** Smooth at both ends, so the lights neither snap on nor off. */
  private get dark(): number { const n = this.night.value; return n * n * (3 - 2 * n); }

  /** Asks for a picture. However many times it is called, one is drawn. */
  private ask(): void { if (!this.raf && !this.over && this.fonts && this.site) this.raf = requestAnimationFrame(this.frame); }
  private frame = (t: number): void => {
    this.raf = 0;
    try { this.tick(t); } catch (e) {
      // Better the flat drawing than a frozen picture.
      console.error('The 3D view stopped working.', e);
      this.lost();
    }
  };

  /** Carries out whatever has been asked for since last time. */
  private catchUp(now: number): void {
    const { due, viewer } = this;
    if (this.over || !this.fonts || !this.site) return;
    if (due.site) this.rebuild(this.site);
    const { built } = this;
    if (!built || !this.rig) return;
    if (due.live && viewer.stage.lights) { shine(viewer.stage.lights, built.site, this.live, this.theme); viewer.restart(); due.live = false; this.dirty = true; }
    if (due.look) {
      due.look = false;
      const { paint } = this;
      paint.from = paint.now; paint.to = ROOM[this.theme];
      paint.t.jump(0);
      if (this.shown) paint.t.go(1, THEME_MS, now); else { paint.t.jump(1); paint.now = paint.to; viewer.look(paint.now); }
    }
    if (due.follow) {
      due.follow = false;
      const first = !this.shown;
      this.run = looks.follow(built, this.followed, first);
      const driven = this.drawn !== null;
      if (this.run && !driven && !first && !this.still) { this.reach.jump(0); this.reach.go(1, clamp(this.run.total / DRAW_IN.speed, DRAW_IN.least, DRAW_IN.most), now); } else this.reach.jump(this.drawn ?? 1);
      this.reached(first);
      this.dirty = true;
    }
    this.aim(now);
    if (due.marks) { due.marks = false; this.outline(); }
  }

  private rebuild(site: Site): void {
    const { viewer } = this;
    this.due.site = false;
    const was = this.built;
    this.grip.clear(false);
    const built = buildSite(site, this.rackIds, viewer.print, was?.objects ?? null, viewer.sides);
    this.built = built;
    viewer.show(built);
    was?.objects.dispose();
    this.run = looks.follow(built, this.followed, true);
    this.reached(true);
    const box = (b: Built | null): string => (b ? [...b.layout.box.min, ...b.layout.box.max].map(Math.round).join() : '');
    const limits = limitsFor(built.layout, viewer.size);
    if (!this.rig) this.rig = new Rig(poseFor({ type: 'home' }, built.layout, viewer.size, this.pad) ?? limits.home, limits, this.still);
    else { this.rig.limits = limits; if (box(was) !== box(built) && !this.rig.steered && this.due.view === 'no') this.due.view = 'go'; }
    this.due.live = this.due.marks = this.dirty = this.pointed = true;
  }

  /** Works out where the camera should be heading. */
  private aim(now: number): void {
    const { due, built, rig, viewer, along } = this;
    if (!built || !rig) return;
    const { size } = viewer;
    const pose = (v: View3D): Pose | null => poseFor(v, built.layout, size, this.pad, built.angle, built.lead);
    if (!this.fitted) { this.fitted = true; rig.limits = limitsFor(built.layout, size); if (!rig.steered && due.view === 'no') due.view = 'jump'; }
    if (along && (due.view !== 'no' || due.pad)) {
      const [a, b] = [pose(along.from), pose(along.to)];
      const at = a && b ? between(a, b, along.t) : (a ?? b);
      if (at) { if (this.shown) rig.track(at, { ...this.pad }); else rig.jump(at, { ...this.pad }); }
    } else if (due.view !== 'no') {
      const to = pose(this.view);
      if (to && (due.view === 'jump' || !this.shown)) rig.jump(to, { ...this.pad }); else if (to) rig.go(to, { ...this.pad }, now);
    } else if (due.pad) {
      // Panels moved: ease the picture over so nothing hides behind them.
      const to = (!rig.steered && pose(this.view)) || rig.bound;
      const { steered } = rig;
      if (this.shown) rig.go(to, { ...this.pad }, now); else rig.jump(to, { ...this.pad });
      rig.steered = steered;
    }
    due.view = 'no'; due.pad = false;
  }

  private reached(instant: boolean): void { if (this.built) looks.reached(this.built, this.run, looks.reachOf(this.run, this.share), instant); }
  /** Share of the followed run that is drawn in. */
  private get share(): number { return this.drawn !== null ? this.reach.value : ease(this.reach.value); }

  private tick(t: number): void {
    const { viewer } = this;
    const { shared } = viewer;
    const gap = t - this.last;
    const seconds = clamp(gap / 1000, 0.001, 0.05);
    this.last = t;
    this.catchUp(t);
    const { built, rig, paint } = this;
    if (!built || !rig) return;

    let again = rig.step(t, seconds);
    const moved = !this.framed || rig.pose !== this.framed.pose || !samePad(rig.pad, this.framed.pad);
    let moving = moved;
    if (paint.t.step(t)) { paint.now = mixLook(paint.from, paint.to, paint.t.value); viewer.look(paint.now); moving = true; }
    if (this.reach.step(t)) { this.reached(false); moving = true; }
    const near = Number(viewer.legible(rig.pose, this.flags.target === 1));
    if (this.shown && !this.still) this.flags.go(near, FLAGS_MS, t); else this.flags.jump(near);
    if (this.flags.step(t)) moving = again = true;
    const easing = built.objects.step(seconds);
    if (easing) moving = true;
    const wasDark = this.night.value;
    if (this.night.step(t)) { moving = moving || this.night.value < 1; this.dirty = again = true; if (wasDark > 0 && this.night.value === 0) viewer.rest(); }
    const held = this.grip.step(t, seconds);
    if (held === 'moving') moving = true;
    if (held !== 'still') again = true;
    const reach = looks.reachOf(this.run, this.share);
    if (reach !== shared.uReach.value) { shared.uReach.value = reach; if (this.drawn !== null) this.reached(false); moving = true; }

    if (this.pointer && (this.pointed || (moved && !again))) this.point();

    const night = this.dark;
    const flows = night > 0 && this.onScreen && !this.still && built.flows;
    if (flows) shared.uTime.value = (shared.uTime.value + seconds) % ((STREAK.apart / STREAK.speed) * 1000);
    if (moving || (flows && night === 1)) viewer.took(gap, night);
    if (this.dirty || moving || flows || (night < 1 && !viewer.settled)) {
      viewer.draw({ pose: rig.pose, pad: rig.pad, night, still: !moving, marks: viewer.marks.any || this.outlines.any || this.grip.carrying, run: this.run !== null || easing, flags: this.flags.value });
      this.framed = { pose: rig.pose, pad: rig.pad };
      this.dirty = false;
    }
    if (!this.shown) { this.shown = true; viewer.warm(); this.say('ready', null); }
    if (again || moving || flows || (night < 1 && !viewer.settled) || this.dirty) this.ask();
  }

  /* ---- hands ---- */

  private aimAt(s: Spot): Aim | null { const { rig, viewer } = this; return rig && { pose: rig.pose, size: viewer.size, pad: rig.pad, x: s.x, y: s.y, touch: s.touch }; }
  private get things(): Things | null { const b = this.built; return b && { site: b.site, layout: b.layout, routes: b.routes.list, glass: this.night.value > 0.5, spaces: this.mode === 'edit', joining: this.mode === 'connect' }; }
  private pickAt(s: Spot): Pick3D | null { const [a, t] = [this.aimAt(s), this.things]; return a && t && pickAt(t, a); }
  /** What a click means. While connecting, gear comes with its closest jack, so that the page can go up to it. */
  private clicked(s: Spot): Pick3D | null {
    const [p, aim, b] = [this.pickAt(s), this.aimAt(s), this.built];
    const near = this.mode === 'connect' && p?.type === 'device' && aim && b ? jackNear(b.layout, aim, p.deviceId) : null;
    return near && p?.type === 'device' ? { ...p, near } : p;
  }

  /** Works out what the pointer is over now. */
  private point(): void {
    this.pointed = false;
    const s = this.pointer;
    const now = s && this.pickAt(s);
    if (!samePick(now, this.hovered)) { this.hovered = now; this.outline(); }
    this.say('hover', s && now && { pick: now, x: s.x, y: s.y });
  }
  private unhover(): void { this.pointer = null; if (!this.hovered) return; this.hovered = null; this.outline(); this.say('hover', null); }

  private outline(): void {
    const { built, viewer, hovered, picked, grip } = this;
    if (!built) return;
    const list = this.outlines.show(built, [
      ...(samePick(hovered, picked) ? [] : [{ pick: hovered, mark: 1 as const }]),
      { pick: picked, mark: 2 }, ...grip.jacks,
    ]);
    viewer.marks.set([...list, ...grip.marks]);
    this.dirty = true;
    this.ask();
  }

  private handlers(): Hands {
    const act = (fn: () => void): void => { if (!this.rig || this.over) return; fn(); this.ask(); };
    return {
      hover: (s) => act(() => { if (!s) this.unhover(); else { this.pointer = s; this.pointed = true; } }),
      click: (s) => act(() => this.say('pick', this.clicked(s))),
      turn: (dx, dy) => act(() => this.rig?.turn(dx, dy)),
      slide: (dx, dy) => act(() => this.rig?.slide(dx, dy, this.viewer.size)),
      flick: (vx, vy) => act(() => this.rig?.flick(vx, vy)),
      zoom: (factor, s) => act(() => { this.zoom(factor, s); if (!s.touch) { this.pointer = s; this.pointed = true; } }),
      grab: (s) => this.grab(s),
      drag: (s) => act(() => { const aim = this.aimAt(s); if (aim) this.grip.drag(aim); }),
      drop: (s) => act(() => { this.canvas.style.cursor = ''; this.grip.drop(s !== null); }),
    };
  }
  /** Towards whatever is under the pointer. */
  private zoom(factor: number, s: Spot): void {
    const { rig, built, viewer } = this;
    if (rig && built) rig.zoom(factor, spotUnder(sight(s.x, s.y, rig.pose, viewer.size, rig.pad), built.layout, rig.pose));
  }
  private grab(s: Spot): boolean {
    const [aim, things] = [this.aimAt(s), this.things];
    if (!this.built || !aim || !things || this.mode === 'look') return false;
    this.unhover();
    if (!this.grip.grab(this.built, this.mode, aim, things)) return false;
    this.canvas.style.cursor = 'grabbing';
    return true;
  }
}

export const createScene: CreateScene = (options) => new Rack3D(options);
