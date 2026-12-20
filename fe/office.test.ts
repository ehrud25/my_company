import { describe, it, expect } from 'vitest';
import { ceoSeat, layoutSeats, meetingSeats, secretaryIdleSeat, secretaryReportSeat } from './office';

const W = 960, H = 600;
const minDist = (pts: { x: number; y: number }[]) => {
  let m = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++)
    m = Math.min(m, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y));
  return m;
};

describe('seat layout', () => {
  for (const [name, fn] of [['desks', layoutSeats], ['meeting', meetingSeats]] as const) {
    it(`${name}: 8 seats, apart and inside canvas`, () => {
      const s = fn(8, W, H);
      expect(s).toHaveLength(8);
      expect(minDist(s)).toBeGreaterThan(50);
      expect(s.every((p) => p.x > 20 && p.x < W - 20 && p.y > 20 && p.y < H - 20)).toBe(true);
    });
  }

  it('CEO seat and secretary idle/report positions are inside canvas and distinct', () => {
    const ceo = ceoSeat(W, H);
    const idle = secretaryIdleSeat(W, H);
    const report = secretaryReportSeat(W, H);
    for (const p of [ceo, idle, report]) {
      expect(p.x).toBeGreaterThan(20);
      expect(p.x).toBeLessThan(W - 20);
      expect(p.y).toBeGreaterThan(20);
      expect(p.y).toBeLessThan(H - 20);
    }
    expect(Math.hypot(ceo.x - report.x, ceo.y - report.y)).toBeGreaterThan(40);
    expect(Math.hypot(idle.x - report.x, idle.y - report.y)).toBeGreaterThan(200);
  });
});
