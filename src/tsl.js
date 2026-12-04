import { Fn, float, vec2, fract, dot } from 'three/tsl';

// Interleaved gradient noise in [0, 1). Cheap, stable from frame to frame, and it looks
// like ordered dithering on screen. It drives the retro dithering of the shafts and god rays.
export const ign = Fn(([p]) => fract(float(52.9829189).mul(fract(dot(p, vec2(0.06711056, 0.00583715))))));
