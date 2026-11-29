import type { Point } from './core';

export interface TourPose extends Point { angle: number }
export interface Tour { length: number; at(s: number): TourPose }

/* A closed walking loop through world points with rounded corners, sampled by distance */
export function buildTour(corners: readonly Point[], radius = 40): Tour {
  const pts: Point[] = [];
  const n = corners.length;
  for (let i = 0; i < n; i++) {
    const prev = corners[(i + n - 1) % n], v = corners[i], next = corners[(i + 1) % n];
    const la = Math.hypot(prev.x - v.x, prev.y - v.y), lb = Math.hypot(next.x - v.x, next.y - v.y);
    const r = Math.min(radius, la / 2, lb / 2);
    const a = { x: v.x + (prev.x - v.x) / la * r, y: v.y + (prev.y - v.y) / la * r };
    const b = { x: v.x + (next.x - v.x) / lb * r, y: v.y + (next.y - v.y) / lb * r };
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      pts.push({ x: u * u * a.x + 2 * u * t * v.x + t * t * b.x, y: u * u * a.y + 2 * u * t * v.y + t * t * b.y });
    }
  }
  pts.push(pts[0]);
  const dist = [0];
  for (let i = 1; i < pts.length; i++) dist.push(dist[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const length = dist[dist.length - 1];
  return {
    length,
    at(s) {
      s = ((s % length) + length) % length;
      let lo = 0, hi = dist.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (dist[mid] <= s) lo = mid; else hi = mid; }
      const a = pts[lo], b = pts[hi], t = (s - dist[lo]) / ((dist[hi] - dist[lo]) || 1);
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    },
  };
}
