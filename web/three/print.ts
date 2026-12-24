// Everything printed in the picture: port numbers, model names and label tape. Words are drawn once onto one shared sheet
// with the site's own font, then placed as small flat pieces. Text is only ever drawn as text.
import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, UnsignedByteType } from 'three';
import { bytes } from './geo/solid.ts';
import type { V3 } from './vec.ts';

const FAMILY = '"Mona Sans Variable", "Mona Sans", system-ui, sans-serif';
/** Weight, width and drawing size in pixels for each kind of printing. */
const STYLE = {
  number: { font: '650 condensed', px: 44 },
  maker: { font: '760 expanded', px: 44 },
  model: { font: '540 semi-condensed', px: 44 },
  tape: { font: '680 semi-condensed', px: 72 },
} as const;
export type Style = keyof typeof STYLE;
/** Small pictures printed next to words. */
export type Mark = 'bolt' | 'battery' | 'power';

/** Where a word sits on the sheet, and its size as a share of its font size. */
type Spot = { u0: number; v0: number; u1: number; v1: number; w: number; h: number; /** Middle of the letters, above the bottom of the piece. */ mid: number };

const WIDE = 2048;
const TALLEST = 4096;
const PAD = 5;

/** Waits for the site's font, but never for long: a plain font is better than an empty label. */
export async function fontReady(patience = 2500): Promise<void> {
  const wanted = [...new Set(Object.values(STYLE).map((s) => s.font))].map((f) => document.fonts.load(`${f} 40px ${FAMILY}`, 'Ag 0123'));
  await Promise.race([Promise.allSettled(wanted), new Promise((r) => setTimeout(r, patience))]);
}

export class Print {
  private canvas = document.createElement('canvas');
  private pen: CanvasRenderingContext2D;
  private spots = new Map<string, Spot>();
  private widths = new Map<string, number>();
  private x = PAD;
  private y = PAD;
  private row = 0;
  /** Gets smaller when a very large site would not fit on the sheet. */
  private scale = 1;
  texture: CanvasTexture;

  constructor() {
    this.canvas.width = WIDE;
    this.canvas.height = 512;
    this.pen = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    this.texture = this.fresh();
    this.wipe();
  }

  /** Width of a line in font sizes. */
  measure = (text: string, style: Style): number => {
    const key = `${style}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.pen.font = `${STYLE[style].font} 100px ${FAMILY}`;
      w = this.pen.measureText(text).width / 100;
      this.widths.set(key, w);
    }
    return w;
  };

  /** Finds (or draws) a line of text on the sheet. */
  word(text: string, style: Style): Spot {
    const key = `${style}|${text}`;
    const known = this.spots.get(key);
    if (known) return known;
    const px = Math.max(12, STYLE[style].px * this.scale);
    const w = this.measure(text, style);
    return this.draw(key, w + 0.12, 1.24, px, (pen) => {
      pen.font = `${STYLE[style].font} ${px}px ${FAMILY}`;
      pen.textBaseline = 'alphabetic';
      pen.fillText(text, 0.06 * px, 0.94 * px);
    });
  }
  mark(name: Mark): Spot {
    const key = `mark|${name}`;
    return this.spots.get(key) ?? this.draw(key, name === 'battery' ? 1.9 : 1, 1, 64 * this.scale, (pen, px) => {
      pen.beginPath();
      if (name === 'bolt') {
        for (const [i, [x, y]] of [[0.58, 0.06], [0.2, 0.56], [0.46, 0.56], [0.38, 0.94], [0.8, 0.4], [0.53, 0.4]].entries()) if (i) pen.lineTo(x * px, y * px); else pen.moveTo(x * px, y * px);
        pen.fill();
      } else if (name === 'battery') {
        pen.lineWidth = 0.09 * px;
        pen.roundRect(0.1 * px, 0.18 * px, 1.55 * px, 0.64 * px, 0.12 * px); pen.stroke();
        pen.fillRect(1.7 * px, 0.38 * px, 0.1 * px, 0.24 * px);
        for (let i = 0; i < 4; i++) pen.fillRect((0.24 + i * 0.34) * px, 0.32 * px, 0.25 * px, 0.36 * px);
      } else {
        pen.lineWidth = 0.12 * px;
        pen.arc(0.5 * px, 0.54 * px, 0.32 * px, -0.95, Math.PI + 0.95); pen.stroke();
        pen.fillRect(0.44 * px, 0.1 * px, 0.12 * px, 0.42 * px);
      }
    });
  }

  private draw(key: string, w: number, h: number, px: number, paint: (pen: CanvasRenderingContext2D, px: number) => void): Spot {
    const [pw, ph] = [Math.min(WIDE - 2 * PAD, Math.ceil(w * px)), Math.ceil(h * px)];
    if (this.x + pw + PAD > WIDE) { this.x = PAD; this.y += this.row + PAD; this.row = 0; }
    while (this.y + ph + PAD > this.canvas.height) {
      if (this.canvas.height >= TALLEST) throw new SheetFull();
      this.grow();
    }
    this.pen.save();
    this.pen.translate(this.x, this.y);
    this.pen.beginPath(); this.pen.rect(0, 0, pw, ph); this.pen.clip();
    this.pen.fillStyle = this.pen.strokeStyle = '#fff';
    paint(this.pen, px);
    this.pen.restore();
    // The sheet can still grow, so places are kept in pixels until they are asked for.
    const spot = { u0: this.x / WIDE, v0: this.y + ph, u1: (this.x + pw) / WIDE, v1: this.y, w: pw / px, h: ph / px, mid: h > 1.1 ? 0.655 : h / 2 };
    this.spots.set(key, spot);
    this.x += pw + PAD;
    this.row = Math.max(this.row, ph);
    this.texture.needsUpdate = true;
    return spot;
  }
  get height(): number { return this.canvas.height; }

  private fresh(): CanvasTexture {
    const t = new CanvasTexture(this.canvas);
    t.format = RedFormat; t.type = UnsignedByteType; t.flipY = false;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8;
    return t;
  }
  private grow(): void {
    const old = document.createElement('canvas');
    old.width = WIDE; old.height = this.canvas.height;
    old.getContext('2d')?.drawImage(this.canvas, 0, 0);
    this.canvas.height *= 2;
    this.black();
    this.pen.drawImage(old, 0, 0);
    this.texture.dispose();
    this.texture = this.fresh();
  }
  private black(): void { this.pen.fillStyle = '#000'; this.pen.fillRect(0, 0, WIDE, this.canvas.height); }

  /** Starts the sheet again, at a smaller drawing size when it overflowed. */
  wipe(smaller = false): void {
    if (smaller) this.scale *= 0.72;
    this.spots.clear();
    this.x = this.y = PAD; this.row = 0;
    this.black();
    this.texture.needsUpdate = true;
  }
  /** Words left over from old versions of the site are cleared out once the sheet is mostly full. */
  get crowded(): boolean { return this.y > TALLEST * 0.6 || this.widths.size > 6000; }

  dispose(): void { this.texture.dispose(); }
}

/** The sheet has no room left: wipe it, draw smaller and start again. */
export class SheetFull extends Error {}

export type Line = { text: string; style: Style; /** Font size in millimetres. */ size: number; color: string; align?: 'left' | 'center' | 'right'; /** Shines by itself, like a screen. */ glow?: boolean; faint?: number; /** Written on a cable's flag, so it appears when the flag does. */ flag?: boolean };

/** Collects pieces of printing into one mesh. Works from a corner and a direction, like Solid. */
export class Ink {
  private print: Print;
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private size: number[] = [];
  private obj: number[] = [];
  private id = 0;
  private o: V3 = [0, 0, 0];
  private turn: 1 | -1 = 1;
  constructor(print: Print) { this.print = print; }

  of(id: number): this { this.id = id; return this; }
  from(o: V3, turn: 1 | -1 = 1): this { this.o = o; this.turn = turn; return this; }
  width(text: string, style: Style): number { return Math.max(0.1, this.print.measure(text, style)); }

  /** Writes a line with its middle at height `y`. `up` lays it on a level surface instead, reading from the front. */
  write(l: Line, x: number, y: number, z: number, flat = false): this {
    if (!l.text) return this;
    const s = this.print.word(l.text, l.style);
    const w = s.w * l.size;
    const left = l.align === 'right' ? x - w : l.align === 'center' ? x - w / 2 : x - 0.06 * l.size;
    return this.piece(s, left, y - (s.h - s.mid) * l.size, w, s.h * l.size, z, l, flat);
  }
  stamp(mark: Mark, size: number, color: string, x: number, y: number, z: number, glow = false): this {
    const s = this.print.mark(mark);
    return this.piece(s, x - (s.w * size) / 2, y - size / 2, s.w * size, size, z, { size, color, glow }, false);
  }

  private piece(s: Spot, x: number, y: number, w: number, h: number, z: number, l: Omit<Line, 'text' | 'style' | 'align'>, flat: boolean): this {
    const { o, turn } = this;
    const c = bytes(l.color);
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const [px, py] = [x + i * w, y + j * h];
      if (flat) this.pos.push(o[0] + turn * px, o[1] + z, o[2] - turn * py); else this.pos.push(o[0] + turn * px, o[1] + py, o[2] + turn * z);
      if (flat) this.nor.push(0, 1, 0); else this.nor.push(0, 0, turn);
      this.uvs.push(i ? s.u1 : s.u0, j ? s.v1 : s.v0);
      this.col.push(c[0], c[1], c[2], Math.round((l.faint ?? 1) * 255));
      this.size.push(l.size, l.flag ? 2 : l.glow ? 1 : 0);
      this.obj.push(this.id);
    }
    return this;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.pos.length / 3;
    const tall = this.print.height;
    const idx = new Uint32Array((n / 4) * 6);
    for (let q = 0; q < n / 4; q++) idx.set([0, 1, 2, 0, 2, 3].map((k) => q * 4 + k), q * 6);
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uvs.map((v, i) => (i % 2 ? v / tall : v))), 2));
    g.setAttribute('aCol', new BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(this.size), 2));
    g.setAttribute('aObj', new BufferAttribute(new Float32Array(this.obj), 1));
    g.setIndex(new BufferAttribute(idx, 1));
    return g;
  }
}
