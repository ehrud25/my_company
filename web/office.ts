export type Pt = { x: number; y: number };
export type Actor = { id: string; name: string; role: string; color: string; x: number; y: number };
export type OfficeState = { w: number; h: number; actors: Actor[]; bubbles: Record<string, string>; meeting: boolean };

/** 책상 좌석: 2행 × 4열. */
export function layoutSeats(n: number, w: number, h: number): Pt[] {
  const cols = Math.ceil(n / 2);
  return Array.from({ length: n }, (_, i) => ({
    x: w * (0.14 + (0.72 * (i % cols)) / Math.max(1, cols - 1)),
    y: i < cols ? h * 0.2 : h * 0.82,
  }));
}

/** 회의 테이블 둘레 좌석. */
export function meetingSeats(n: number, w: number, h: number): Pt[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: w / 2 + Math.cos(a) * w * 0.17, y: h / 2 + Math.sin(a) * h * 0.2 };
  });
}

const ROLE_COLORS = ['#e76f51', '#2a9d8f', '#e9c46a', '#457b9d', '#9b5de5', '#f4a261', '#06d6a0', '#8d99ae'];
export const colorFor = (i: number) => ROLE_COLORS[i % ROLE_COLORS.length];

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ''; }
    cur += ch;
  }
  lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += '…'; }
  return lines;
}

export function renderOffice(ctx: CanvasRenderingContext2D, s: OfficeState) {
  const { w, h } = s;
  ctx.clearRect(0, 0, w, h);
  // 바닥 타일
  for (let y = 0; y < h; y += 40) for (let x = 0; x < w; x += 40) {
    ctx.fillStyle = (x / 40 + y / 40) % 2 ? '#e8d5b5' : '#dfc9a4';
    ctx.fillRect(x, y, 40, 40);
  }
  // 책상 + 모니터
  for (const d of layoutSeats(s.actors.length, w, h)) {
    ctx.fillStyle = '#8b5e3c'; ctx.fillRect(d.x - 42, d.y - 8, 84, 34);
    ctx.fillStyle = '#2b2d42'; ctx.fillRect(d.x - 14, d.y - 4, 28, 16);
    ctx.fillStyle = '#8ecae6'; ctx.fillRect(d.x - 11, d.y - 1, 22, 10);
  }
  // 회의 테이블
  ctx.fillStyle = '#6b4226';
  ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * 0.1, h * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(s.meeting ? '회의 중' : '회의실', w / 2, h / 2 + 4);
  // 직원
  for (const a of s.actors) {
    ctx.fillStyle = a.color; ctx.fillRect(a.x - 9, a.y - 2, 18, 22);
    ctx.fillStyle = '#ffd7ba'; ctx.beginPath(); ctx.arc(a.x, a.y - 10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#222'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${a.name} · ${a.role}`, a.x, a.y + 34);
  }
  // 말풍선 (맨 위에 그림)
  ctx.font = '12px sans-serif';
  for (const a of s.actors) {
    const t = s.bubbles[a.id];
    if (!t) continue;
    const lines = wrap(ctx, t, 190, 5);
    const bw = 206, bh = lines.length * 15 + 12;
    const bx = Math.min(Math.max(a.x - bw / 2, 4), w - bw - 4);
    const by = Math.max(a.y - 28 - bh, 4);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#333';
    ctx.fillRect(bx, by, bw, bh); ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#111'; ctx.textAlign = 'left';
    lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 17 + i * 15));
  }
}
