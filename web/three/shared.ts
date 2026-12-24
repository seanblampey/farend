// The numbers every shader reads. There is one copy, so a change to the room or the light reaches everything at once.
import { Color, Matrix3, Matrix4, Vector2, Vector3, type DepthTexture, type Texture } from 'three';

type Slot<T> = { value: T };
const slot = <T>(value: T): Slot<T> => ({ value });

export type Shared = ReturnType<typeof makeShared>;
export function makeShared() {
  return {
    /** What objects.ts says about each thing. */
    uState: slot<Texture | null>(null),
    /* daylight */
    uShadows: slot<DepthTexture | null>(null),
    uBeamWay: slot<Vector3[]>([]),
    uBeam: slot<Vector3[]>([]),
    uBeamMap: slot<Matrix4[]>([]),
    uBounce: slot(new Color()),
    /** Extra light from the camera's side, turned up when looking at the backs of things. */
    uFill: slot(new Color(0, 0, 0)),
    /** How far off a surface to look for shadows, so nothing shades itself. */
    uSkin: slot(1),
    /* what shiny things reflect */
    uWindow: slot(new Matrix3()),
    uGlass: slot(new Color()),
    uCeiling: slot(new Color()),
    uGround: slot(new Color()),
    /** What things that aren't being followed fade towards. */
    uQuiet: slot(new Color()),
    /** 0 lights on, 1 lights off. */
    uNight: slot(0),
    /** How far along the followed run is drawn in, in millimetres. */
    uReach: slot(1e6),
    /** Seconds, for light moving down the cables. */
    uTime: slot(0),
    /** How far the little flags on the cables are unfolded, 0 to 1. */
    uFlags: slot(0),
    /** Size of the picture in pixels. */
    uSize: slot(new Vector2(1, 1)),
    /** Pixels per millimetre at a distance of one millimetre. */
    uZoom: slot(1),
    /** Changes each time, so fine noise averages away while the picture settles. */
    uSeed: slot(0),
    /** Where this frame looks for shadows beside each spot (any two numbers from 0 to 1), and how far away at most, in dots. */
    uBeside: slot(new Vector3()),
    /** Printed words and numbers. */
    uPrint: slot<Texture | null>(null),
  };
}
