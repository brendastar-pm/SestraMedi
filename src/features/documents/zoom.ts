/**
 * Math for pinch-to-zoom in the document viewer. Pure module, tested in tests/zoom.test.ts.
 */

export const MIN_SCALE = 1;
export const MAX_SCALE = 5;
export const DOUBLE_TAP_SCALE = 2.5;

export interface Point {
  x: number;
  y: number;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** New scale from the pinch start: the ratio of finger distances. */
export function pinchScale(startScale: number, startDistance: number, currentDistance: number): number {
  if (startDistance <= 0) return clampScale(startScale);
  return clampScale((startScale * currentDistance) / startDistance);
}

/**
 * Keeps the zoomed picture on screen: at scale s a side of length L can move
 * at most (s - 1) * L / 2 from the center in either direction.
 */
export function clampOffset(offset: number, scale: number, length: number): number {
  const max = Math.max(0, ((scale - 1) * length) / 2);
  return Math.min(max, Math.max(-max, offset));
}
