// What the 3D rack can do. Pages talk to it only through this interface.
import type { Side } from '../../shared/lookup.ts';
import type { Site, SiteLive } from '../../shared/schema.ts';

export type Jack3D = { deviceId: string; portId: string; side: Side };
/** One jack of a device that is already known. */
export type OwnJack = Omit<Jack3D, 'deviceId'>;

export type Pick3D =
  | { type: 'rack'; rackId: string }
  /** While connecting it comes with its jack closest to the pointer, and `close` when that is large enough to pick as it is, so coming closer would change nothing. */
  | { type: 'device'; deviceId: string; near?: OwnJack; close?: true }
  | { type: 'port'; deviceId: string; portId: string; side: Side }
  | { type: 'cable'; cableId: string }
  /** An empty rack unit, only while editing. */
  | { type: 'space'; rackId: string; u: number };

export type View3D =
  | { type: 'home' } // a three-quarter view of every rack shown
  | { type: 'front' } // flat on, like a drawing
  | { type: 'back' }
  | { type: 'rack'; rackId: string }
  | { type: 'device'; deviceId: string }
  /** A device from near enough to pick its jacks: all of it when there is room for that, or else the part round `near`. Seen from the side they are on. */
  | { type: 'jacks'; deviceId: string; near?: OwnJack }
  | { type: 'port'; deviceId: string; portId: string }
  /** The lead in this jack from one end to the other. Just the jack when its other end can't be seen from the same side. */
  | { type: 'lead'; deviceId: string; portId: string };

export type Hover3D = { pick: Pick3D; /** Pixels from the canvas's top-left corner. */ x: number; y: number } | null;

export type Events3D = {
  hover: Hover3D;
  /** A click or tap. null when it landed on nothing. */
  pick: Pick3D | null;
  /** Dragging a device while editing. `ok` says whether it can go there; `done` is true once, on letting go. */
  move: { deviceId: string; rackId: string; u: number; offset: number; ok: boolean; done: boolean };
  /** Pulling a cable out of one jack while connecting. `to` is the jack it is held to, if any; `done` is true once, on letting go. */
  connect: { from: Jack3D; to: Jack3D | null; done: boolean };
  /** The first full picture is on screen. */
  ready: null;
  /** The graphics card gave up. Show the flat drawing instead. */
  lost: null;
};

export type SceneOptions = {
  canvas: HTMLCanvasElement;
  /** Skip moves and pulses, and jump straight to each view. */
  reducedMotion: boolean;
  /** Leave the page showing behind the racks instead of drawing the wall. */
  transparent?: boolean;
  /** Ignore the mouse: the page is driving the camera. */
  passive?: boolean;
  /** 'low' for phones and old laptops. Worked out automatically when left out. */
  quality?: 'high' | 'low';
};

export interface RackScene {
  setSite(site: Site, rackIds?: string[]): void;
  /** Lights on the ports: linked, slow, off, faulty. null for a record with no live information. */
  setLive(live: SiteLive | null): void;
  /** The colour of the room, to match the page. */
  setTheme(theme: 'light' | 'dark'): void;
  /** true: the room as it is. false: lights off, equipment turns to glass and the network's traffic shows. */
  setLights(on: boolean, instant?: boolean): void;
  /** For scroll-driven pages: 0 is lights on, 1 is lights off. */
  setLightsMix(mix: number): void;
  setView(view: View3D, instant?: boolean): void;
  /** For scroll-driven pages: a point on the way from one view to another, 0 to 1. */
  setViewBetween(from: View3D, to: View3D, t: number): void;
  /** Lights up these cables (and the jacks and gear on them) and greys everything else. null to stop. */
  follow(cableIds: string[] | null): void;
  /** For scroll-driven pages: how much of the followed run is drawn in, 0 to 1. */
  setFollowProgress(t: number): void;
  select(pick: Pick3D | null): void;
  /** `lead` is the colour of the cable people pull while connecting, or null when they haven't picked one. */
  setMode(mode: 'look' | 'edit' | 'connect', lead?: string | null): void;
  on<K extends keyof Events3D>(event: K, fn: (value: Events3D[K]) => void): () => void;
  /** Where something is on the canvas, in CSS pixels. null when it is behind the camera or not shown. */
  locate(pick: Pick3D): { x: number; y: number } | null;
  /** A picture of the current view. */
  picture(width: number, height: number): Promise<Blob>;
  /** Pixels to keep clear on each side, where panels float over the canvas. Views frame the racks in what is left. */
  setPadding(p: { top: number; right: number; bottom: number; left: number }): void;
  resize(): void;
  dispose(): void;
}

export type CreateScene = (options: SceneOptions) => RackScene;
