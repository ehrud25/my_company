export type Pt = { x: number; y: number };

export type TeamKey = 'research' | 'product' | 'creative' | 'ops';

export type Actor = {
  id: string;
  name: string;
  role: string;
  model?: string;
  team?: TeamKey;
  color: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
};

export type SecretaryMode = 'idle' | 'walking_to_ceo' | 'reporting' | 'returning';

export type SecretaryState = {
  name: string;
  role: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mode: SecretaryMode;
  bubble?: string;
};

export type OfficeState = {
  w: number;
  h: number;
  actors: Actor[];
  bubbles: Record<string, string>;
  meeting: boolean;
  phase?: string;
  speakingId?: string | null;
  hoveredId?: string | null;
  selectedId?: string | null;
  activeTeam?: TeamKey | 'all';
  bgImage?: HTMLImageElement | null;
  time?: number;
  secretary?: SecretaryState;
  ceoHovered?: boolean;
  secretaryHovered?: boolean;
};

export type SceneRect = { ox: number; oy: number; rw: number; rh: number };

/** 16:9 아이소메트릭 배경을 왜곡 없이 뷰포트에 채우는 cover 투영 사각형 계산. */
export function computeSceneRect(w: number, h: number, imgW = 16, imgH = 9): SceneRect {
  const scale = Math.max(w / imgW, h / imgH);
  const rw = imgW * scale;
  const rh = imgH * scale;
  return { ox: (w - rw) / 2, oy: (h - rh) / 2, rw, rh };
}

/** 정규화 좌표(0..1)를 현재 캔버스 픽셀 좌표로 변환. */
export function normToCanvas(nx: number, ny: number, rect: SceneRect): Pt {
  return { x: rect.ox + nx * rect.rw, y: rect.oy + ny * rect.rh };
}

/**
 * 8명 직원 책상 좌석 (정규화 좌표, office-bg.jpg의 4개 컬러 팀 포드 의자 중심에 정밀 보정).
 * 순서: employees.json 인덱스 매핑
 * 0 market(한도현) -> 오렌지 좌, 1 trend(서지안) -> 오렌지 우,
 * 2 planner(윤태성) -> 로얄블루 좌, 3 cto(강민재) -> 로얄블루 우,
 * 4 design(임서윤) -> 스카이블루 좌, 5 finance(오재석) -> 세이지그린 좌,
 * 6 marketing(배하은) -> 스카이블루 우, 7 risk(정우진) -> 세이지그린 우
 */
const DESK_NORM: readonly Pt[] = [
  { x: 0.520, y: 0.768 }, // 0: 시장조사 (오렌지 포드 좌)
  { x: 0.574, y: 0.808 }, // 1: 트렌드분석 (오렌지 포드 우)
  { x: 0.583, y: 0.395 }, // 2: 기획 (로얄블루 포드 좌)
  { x: 0.638, y: 0.432 }, // 3: 개발 (로얄블루 포드 우)
  { x: 0.585, y: 0.598 }, // 4: 디자인 (스카이블루 포드 좌)
  { x: 0.768, y: 0.668 }, // 5: 재무 (세이지그린 포드 좌)
  { x: 0.638, y: 0.636 }, // 6: 마케팅 (스카이블루 포드 우)
  { x: 0.828, y: 0.710 }, // 7: 리스크 (세이지그린 포드 우)
];

/**
 * 중앙 회의 테이블 & 화이트보드 주변 8좌석 (정규화 좌표).
 * 2번(기획·사회자)은 화이트보드 앞 발표 위치에 배치.
 */
const MEETING_NORM: readonly Pt[] = [
  { x: 0.365, y: 0.412 }, // 0: 좌상단
  { x: 0.425, y: 0.380 }, // 1: 상단 좌
  { x: 0.502, y: 0.365 }, // 2: 화이트보드 발표자 (기획/사회자)
  { x: 0.542, y: 0.440 }, // 3: 우측 끝
  { x: 0.520, y: 0.525 }, // 4: 우하단
  { x: 0.455, y: 0.540 }, // 5: 하단 중앙
  { x: 0.395, y: 0.515 }, // 6: 좌하단
  { x: 0.335, y: 0.495 }, // 7: 좌측 끝
];

/** 4개 팀 포드 간판 위치 및 라벨. */
const TEAM_SIGNS: readonly { team: TeamKey; label: string; nx: number; ny: number; accent: string }[] = [
  { team: 'product', label: '기획 · 개발팀', nx: 0.650, ny: 0.326, accent: '#2563eb' },
  { team: 'creative', label: '디자인 · 마케팅', nx: 0.642, ny: 0.533, accent: '#0284c7' },
  { team: 'ops', label: '재무 · 리스크', nx: 0.825, ny: 0.602, accent: '#16a34a' },
  { team: 'research', label: '시장 · 트렌드', nx: 0.580, ny: 0.706, accent: '#ea580c' },
];

export const RECEPTION_PENGUIN_NORM: Pt = { x: 0.322, y: 0.728 };
/** 우측 서재 앞 원목 임원 데스크 (대표님 자리). */
export const CEO_SEAT_NORM: Pt = { x: 0.913, y: 0.494 };
/** 전담 비서 기본 대기 위치 (리셉션 옆). */
export const SECRETARY_IDLE_NORM: Pt = { x: 0.365, y: 0.720 };
/** 전담 비서가 대표님 책상 앞에 서서 최종 보고하는 위치. */
export const SECRETARY_REPORT_NORM: Pt = { x: 0.852, y: 0.562 };

function clampSeat(pt: Pt, w: number, h: number): Pt {
  return { x: Math.min(Math.max(pt.x, 30), w - 30), y: Math.min(Math.max(pt.y, 30), h - 30) };
}

export function ceoSeat(w: number, h: number): Pt {
  return clampSeat(normToCanvas(CEO_SEAT_NORM.x, CEO_SEAT_NORM.y, computeSceneRect(w, h)), w, h);
}

export function secretaryIdleSeat(w: number, h: number): Pt {
  return clampSeat(normToCanvas(SECRETARY_IDLE_NORM.x, SECRETARY_IDLE_NORM.y, computeSceneRect(w, h)), w, h);
}

export function secretaryReportSeat(w: number, h: number): Pt {
  return clampSeat(normToCanvas(SECRETARY_REPORT_NORM.x, SECRETARY_REPORT_NORM.y, computeSceneRect(w, h)), w, h);
}

export function teamForId(id: string): TeamKey {
  if (id === 'market' || id === 'trend') return 'research';
  if (id === 'planner' || id === 'cto') return 'product';
  if (id === 'design' || id === 'marketing') return 'creative';
  return 'ops';
}

/** 책상 좌석 좌표를 현재 캔버스 크기에 맞춰 반환. */
export function layoutSeats(n: number, w: number, h: number): Pt[] {
  const rect = computeSceneRect(w, h);
  return Array.from({ length: n }, (_, i) => {
    const norm = DESK_NORM[i] ?? {
      x: 0.25 + ((i % 4) * 0.16),
      y: 0.35 + (Math.floor(i / 4) * 0.2),
    };
    const pt = normToCanvas(norm.x, norm.y, rect);
    return {
      x: Math.min(Math.max(pt.x, 30), w - 30),
      y: Math.min(Math.max(pt.y, 30), h - 30),
    };
  });
}

/** 회의 테이블 둘레 좌석 좌표를 현재 캔버스 크기에 맞춰 반환. */
export function meetingSeats(n: number, w: number, h: number): Pt[] {
  const rect = computeSceneRect(w, h);
  return Array.from({ length: n }, (_, i) => {
    const norm = MEETING_NORM[i] ?? {
      x: 0.45 + Math.cos((i / Math.max(1, n)) * Math.PI * 2) * 0.1,
      y: 0.46 + Math.sin((i / Math.max(1, n)) * Math.PI * 2) * 0.08,
    };
    const pt = normToCanvas(norm.x, norm.y, rect);
    return {
      x: Math.min(Math.max(pt.x, 30), w - 30),
      y: Math.min(Math.max(pt.y, 30), h - 30),
    };
  });
}

const ROLE_COLORS = ['#ea580c', '#f59e0b', '#2563eb', '#0284c7', '#8b5cf6', '#16a34a', '#ec4899', '#0f766e'];
export const colorFor = (i: number) => ROLE_COLORS[i % ROLE_COLORS.length];

type AvatarStyle = {
  hair: string;
  skin: string;
  shirt: string;
  accent: string;
  glasses?: boolean;
  longHair?: boolean;
};

const AVATAR_STYLES: Record<string, AvatarStyle> = {
  market:    { hair: '#3b2f2f', skin: '#fdd9b5', shirt: '#ea580c', accent: '#fed7aa', glasses: true },
  trend:     { hair: '#4a2c2a', skin: '#ffe0c2', shirt: '#f59e0b', accent: '#fef3c7', longHair: true },
  planner:   { hair: '#1e293b', skin: '#fcd5b0', shirt: '#2563eb', accent: '#bfdbfe', glasses: true },
  cto:       { hair: '#0f172a', skin: '#f6cca5', shirt: '#1d4ed8', accent: '#93c5fd' },
  design:    { hair: '#581c87', skin: '#ffe2c6', shirt: '#7c3aed', accent: '#ede9fe', longHair: true },
  finance:   { hair: '#334155', skin: '#f8d0aa', shirt: '#15803d', accent: '#bbf7d0', glasses: true },
  marketing: { hair: '#7c2d12', skin: '#ffe0c2', shirt: '#db2777', accent: '#fce7f3', longHair: true },
  risk:      { hair: '#1f2937', skin: '#f7cfa9', shirt: '#0f766e', accent: '#ccfbf1', glasses: true },
  ceo:       { hair: '#111827', skin: '#fdd9b5', shirt: '#1e293b', accent: '#fbbf24' },
  secretary: { hair: '#312e81', skin: '#ffe2c6', shirt: '#4f46e5', accent: '#e0e7ff', longHair: true },
};

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      continue;
    }
    if (ctx.measureText(cur + ch).width > maxW && cur.length > 0) {
      lines.push(cur);
      cur = '';
    }
    cur += ch;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, '…');
  }
  return lines;
}

function drawFallbackBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const sky = ctx.createLinearGradient(0, 0, w, h * 0.6);
  sky.addColorStop(0, '#7c8ce0');
  sky.addColorStop(0.55, '#e89bb5');
  sky.addColorStop(1, '#f8b970');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 아이소메트릭 다이아몬드 바닥 폴백
  ctx.fillStyle = '#f2c894';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.14);
  ctx.lineTo(w * 0.94, h * 0.52);
  ctx.lineTo(w * 0.5, h * 0.92);
  ctx.lineTo(w * 0.06, h * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#c98a52';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawTeamSigns(ctx: CanvasRenderingContext2D, rect: SceneRect, activeTeam: TeamKey | 'all') {
  const scale = Math.max(0.7, Math.min(1.25, rect.rw / 1380));
  ctx.save();
  ctx.font = `700 ${Math.round(11 * scale)}px "Pretendard", "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (const sign of TEAM_SIGNS) {
    const p = normToCanvas(sign.nx, sign.ny, rect);
    const dimmed = activeTeam !== 'all' && activeTeam !== sign.team;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(0.455); // 아이소메트릭 간판 기울기
    ctx.globalAlpha = dimmed ? 0.45 : 0.95;
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
    ctx.shadowBlur = 4;
    ctx.fillText(sign.label, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawWhiteboardStatus(ctx: CanvasRenderingContext2D, rect: SceneRect, meeting: boolean, phase?: string) {
  const p = normToCanvas(0.474, 0.340, rect);
  const scale = Math.max(0.7, Math.min(1.2, rect.rw / 1380));
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.transform(1, 0.46, 0, 1, 0, 0); // 아이소메트릭 세로 보드 투영
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (meeting) {
    ctx.fillStyle = '#2563eb';
    ctx.font = `800 ${Math.round(10 * scale)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.fillText('LIVE MEETING', 0, -9 * scale);
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(11 * scale)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.fillText(phase ? `${phase} 진행 중` : '회의 진행 중', 0, 7 * scale);
  } else {
    ctx.fillStyle = '#64748b';
    ctx.font = `700 ${Math.round(9.5 * scale)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.fillText('MY COMPANY', 0, -6 * scale);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 ${Math.round(8.5 * scale)}px "Pretendard", "Malgun Gothic", sans-serif`;
    ctx.fillText('아이디어 회의실', 0, 7 * scale);
  }
  ctx.restore();
}

function drawChibiActor(
  ctx: CanvasRenderingContext2D,
  a: Actor,
  idx: number,
  scale: number,
  t: number,
  opts: { isHovered: boolean; isSelected: boolean; isSpeaking: boolean; dimmed: boolean; isMoving: boolean }
) {
  const style = AVATAR_STYLES[a.id] ?? { hair: '#1e293b', skin: '#fdd9b5', shirt: a.color, accent: '#e2e8f0' };
  const bob = opts.isMoving ? Math.abs(Math.sin(t * 0.014 + idx)) * 3.5 * scale : Math.sin(t * 0.0032 + idx * 1.1) * 1.4 * scale;
  const x = a.x;
  const y = a.y - bob;

  ctx.save();
  ctx.globalAlpha = opts.dimmed ? 0.35 : 1;

  // 선택 / 호버 / 발언 하이라이트 링
  if (opts.isSpeaking || opts.isSelected || opts.isHovered) {
    const pulse = opts.isSpeaking ? 1 + Math.sin(t * 0.009) * 0.14 : 1;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(a.x, a.y + 8 * scale, 18 * scale * pulse, 9.5 * scale * pulse, 0, 0, Math.PI * 2);
    ctx.fillStyle = opts.isSpeaking
      ? 'rgba(59, 130, 246, 0.25)'
      : opts.isSelected
      ? 'rgba(245, 158, 11, 0.28)'
      : 'rgba(255, 255, 255, 0.35)';
    ctx.fill();
    ctx.lineWidth = 2 * scale;
    ctx.strokeStyle = opts.isSpeaking ? '#3b82f6' : opts.isSelected ? '#f59e0b' : '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  // 바닥 그림자
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.beginPath();
  ctx.ellipse(a.x, a.y + 8 * scale, 11 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 다리 (이동 시 살짝 교차)
  const stride = opts.isMoving ? Math.sin(t * 0.014 + idx) * 2.5 * scale : 0;
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, x - 5.5 * scale, y + 1 * scale + stride, 4.2 * scale, 7 * scale, 2 * scale);
  ctx.fill();
  roundRectPath(ctx, x + 1.3 * scale, y + 1 * scale - stride, 4.2 * scale, 7 * scale, 2 * scale);
  ctx.fill();

  // 상체 (라운드 치비 몸통)
  ctx.fillStyle = style.shirt;
  roundRectPath(ctx, x - 9 * scale, y - 12 * scale, 18 * scale, 15 * scale, 6 * scale);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 1.2 * scale;
  ctx.stroke();

  // 셔츠 칼라 / V넥 포인트
  ctx.fillStyle = style.accent;
  ctx.beginPath();
  ctx.moveTo(x - 4 * scale, y - 12 * scale);
  ctx.lineTo(x + 4 * scale, y - 12 * scale);
  ctx.lineTo(x, y - 5.5 * scale);
  ctx.closePath();
  ctx.fill();

  // 긴 머리 뒷부분
  if (style.longHair) {
    ctx.fillStyle = style.hair;
    roundRectPath(ctx, x - 11.5 * scale, y - 28 * scale, 23 * scale, 20 * scale, 9 * scale);
    ctx.fill();
  }

  // 얼굴 (동그란 치비 헤드)
  ctx.fillStyle = style.skin;
  ctx.beginPath();
  ctx.arc(x, y - 21 * scale, 10.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 72, 42, 0.35)';
  ctx.lineWidth = 1.1 * scale;
  ctx.stroke();

  // 볼터치
  ctx.fillStyle = 'rgba(244, 114, 182, 0.28)';
  ctx.beginPath();
  ctx.arc(x - 5.8 * scale, y - 18.2 * scale, 2.1 * scale, 0, Math.PI * 2);
  ctx.arc(x + 5.8 * scale, y - 18.2 * scale, 2.1 * scale, 0, Math.PI * 2);
  ctx.fill();

  // 머리카락 앞머리
  ctx.fillStyle = style.hair;
  ctx.beginPath();
  ctx.arc(x, y - 22.8 * scale, 10.8 * scale, Math.PI * 1.04, Math.PI * 1.96);
  ctx.quadraticCurveTo(x + 6 * scale, y - 23 * scale, x, y - 25.5 * scale);
  ctx.quadraticCurveTo(x - 6 * scale, y - 23 * scale, x - 10.6 * scale, y - 22.8 * scale);
  ctx.fill();

  // 눈 (가끔 깜빡임)
  const blink = Math.sin(t * 0.0016 + idx * 2.7) > 0.985;
  ctx.fillStyle = '#0f172a';
  if (blink) {
    ctx.fillRect(x - 5.5 * scale, y - 20.5 * scale, 3 * scale, 1 * scale);
    ctx.fillRect(x + 2.5 * scale, y - 20.5 * scale, 3 * scale, 1 * scale);
  } else {
    ctx.beginPath();
    ctx.arc(x - 3.8 * scale, y - 20.5 * scale, 1.5 * scale, 0, Math.PI * 2);
    ctx.arc(x + 3.8 * scale, y - 20.5 * scale, 1.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    // 눈 하이라이트
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - 4.3 * scale, y - 21.1 * scale, 0.55 * scale, 0, Math.PI * 2);
    ctx.arc(x + 3.3 * scale, y - 21.1 * scale, 0.55 * scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // 안경
  if (style.glasses) {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.1 * scale;
    ctx.strokeRect(x - 6.8 * scale, y - 22.5 * scale, 5.4 * scale, 3.8 * scale);
    ctx.strokeRect(x + 1.4 * scale, y - 22.5 * scale, 5.4 * scale, 3.8 * scale);
    ctx.beginPath();
    ctx.moveTo(x - 1.4 * scale, y - 20.6 * scale);
    ctx.lineTo(x + 1.4 * scale, y - 20.6 * scale);
    ctx.stroke();
  }

  // 미소 (발언 중이면 입 벌림)
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.1 * scale;
  if (opts.isSpeaking) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(x, y - 16.5 * scale, 1.8 * scale, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(x, y - 17.5 * scale, 2.2 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}

function drawNamePill(
  ctx: CanvasRenderingContext2D,
  a: Actor,
  scale: number,
  opts: { isHovered: boolean; isSelected: boolean; isSpeaking: boolean; dimmed: boolean; meeting: boolean }
) {
  ctx.save();
  ctx.globalAlpha = opts.dimmed ? 0.42 : 1;

  const fontSize = Math.round(11 * scale);
  ctx.font = `700 ${fontSize}px "Pretendard", "Malgun Gothic", sans-serif`;
  const label = `${a.name} · ${a.role}`;
  const textW = ctx.measureText(label).width;
  const padX = 8 * scale;
  const dotSpace = 10 * scale;
  const pillW = textW + padX * 2 + dotSpace;
  const pillH = 20 * scale;
  const px = a.x - pillW / 2;
  const py = a.y + (opts.isHovered ? 11 : 13) * scale;

  ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
  ctx.shadowBlur = 8 * scale;
  ctx.shadowOffsetY = 2 * scale;
  ctx.fillStyle = opts.isSelected ? '#0f172a' : 'rgba(255, 255, 255, 0.94)';
  roundRectPath(ctx, px, py, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = opts.isSpeaking ? '#3b82f6' : opts.isSelected ? '#f59e0b' : 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = (opts.isSpeaking || opts.isSelected ? 1.6 : 1) * scale;
  ctx.stroke();

  // 상태 점
  ctx.fillStyle = opts.isSpeaking ? '#3b82f6' : opts.meeting ? '#f59e0b' : '#10b981';
  ctx.beginPath();
  ctx.arc(px + padX + 2.5 * scale, py + pillH / 2, 3 * scale, 0, Math.PI * 2);
  ctx.fill();

  // 이름 텍스트
  ctx.fillStyle = opts.isSelected ? '#ffffff' : '#0f172a';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px + padX + dotSpace, py + pillH / 2 + 0.5);
  ctx.restore();
}

function drawSpeechBubble(ctx: CanvasRenderingContext2D, a: Actor, text: string, w: number, scale: number) {
  ctx.save();
  const fontSize = Math.round(12 * scale);
  const maxTextW = Math.round(220 * scale);
  ctx.font = `500 ${fontSize}px "Pretendard", "Malgun Gothic", sans-serif`;
  const lines = wrap(ctx, text, maxTextW, 4);
  const lineH = Math.round(17 * scale);
  const headerH = Math.round(18 * scale);
  const padX = Math.round(12 * scale);
  const padY = Math.round(9 * scale);
  const bw = Math.max(150 * scale, Math.min(maxTextW + padX * 2, Math.max(...lines.map((l) => ctx.measureText(l).width), 110 * scale) + padX * 2));
  const bh = headerH + lines.length * lineH + padY * 2;
  const bx = Math.min(Math.max(a.x - bw / 2, 14), w - bw - 14);
  const by = Math.max(a.y - 42 * scale - bh, 64);

  // 그림자 + 카드
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 16 * scale;
  ctx.shadowOffsetY = 6 * scale;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
  roundRectPath(ctx, bx, by, bw, bh, 12 * scale);
  ctx.fill();

  // 말풍선 꼬리
  const tailX = Math.min(Math.max(a.x, bx + 18 * scale), bx + bw - 18 * scale);
  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.moveTo(tailX - 6 * scale, by + bh - 1);
  ctx.lineTo(tailX + 6 * scale, by + bh - 1);
  ctx.lineTo(tailX, by + bh + 7 * scale);
  ctx.closePath();
  ctx.fill();

  // 테두리
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, bx, by, bw, bh, 12 * scale);
  ctx.stroke();

  // 상단 화자 헤더
  ctx.fillStyle = a.color;
  ctx.beginPath();
  ctx.arc(bx + padX + 4 * scale, by + padY + 6 * scale, 3.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.font = `700 ${Math.round(11 * scale)}px "Pretendard", "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${a.name} (${a.role})`, bx + padX + 12 * scale, by + padY);

  // 본문
  ctx.fillStyle = '#0f172a';
  ctx.font = `500 ${fontSize}px "Pretendard", "Malgun Gothic", sans-serif`;
  lines.forEach((line, i) => {
    ctx.fillText(line, bx + padX, by + padY + headerH + i * lineH);
  });
  ctx.restore();
}

export function renderOffice(ctx: CanvasRenderingContext2D, s: OfficeState) {
  const { w, h } = s;
  const t = s.time ?? performance.now();
  const activeTeam = s.activeTeam ?? 'all';
  ctx.clearRect(0, 0, w, h);

  // 1. 고해상도 아이소메트릭 배경 이미지 (cover 투영)
  const bg = s.bgImage;
  let rect = computeSceneRect(w, h);
  if (bg && bg.complete && bg.naturalWidth > 0) {
    rect = computeSceneRect(w, h, bg.naturalWidth, bg.naturalHeight);
    ctx.drawImage(bg, rect.ox, rect.oy, rect.rw, rect.rh);
  } else {
    drawFallbackBackdrop(ctx, w, h);
  }

  // 2. 아이소메트릭 팀 간판 & 화이트보드 라이브 상태
  drawTeamSigns(ctx, rect, activeTeam);
  drawWhiteboardStatus(ctx, rect, s.meeting, s.phase);

  const scale = Math.max(0.78, Math.min(1.22, rect.rw / 1360));
  const ceoPt = clampSeat(normToCanvas(CEO_SEAT_NORM.x, CEO_SEAT_NORM.y, rect), w, h);

  // 2.5. 비서가 대표님 자리로 이동 중일 때 부드러운 안내 점선 경로 표시
  if (s.secretary && s.secretary.mode === 'walking_to_ceo') {
    const dest = clampSeat(normToCanvas(SECRETARY_REPORT_NORM.x, SECRETARY_REPORT_NORM.y, rect), w, h);
    ctx.save();
    ctx.setLineDash([6 * scale, 6 * scale]);
    ctx.lineDashOffset = -(t * 0.03);
    ctx.strokeStyle = 'rgba(79, 70, 229, 0.55)';
    ctx.lineWidth = 2.5 * scale;
    ctx.beginPath();
    ctx.moveTo(s.secretary.x, s.secretary.y + 6 * scale);
    ctx.lineTo(dest.x, dest.y + 6 * scale);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Y-정렬로 원근감 있게 직원 + 대표님 + 비서 캐릭터 렌더링
  type Drawable = { kind: 'emp'; a: Actor; idx: number; y: number } | { kind: 'ceo'; y: number } | { kind: 'sec'; y: number };
  const drawables: Drawable[] = s.actors.map((a, idx) => ({ kind: 'emp', a, idx, y: a.y }));
  drawables.push({ kind: 'ceo', y: ceoPt.y });
  if (s.secretary) drawables.push({ kind: 'sec', y: s.secretary.y });
  drawables.sort((p, q) => p.y - q.y);

  for (const item of drawables) {
    if (item.kind === 'emp') {
      const { a, idx } = item;
      const team = a.team ?? teamForId(a.id);
      const dimmed = activeTeam !== 'all' && activeTeam !== team;
      const isMoving = Math.hypot(a.vx ?? 0, a.vy ?? 0) > 0.35;
      drawChibiActor(ctx, a, idx, scale, t, {
        isHovered: s.hoveredId === a.id,
        isSelected: s.selectedId === a.id,
        isSpeaking: s.speakingId === a.id,
        dimmed,
        isMoving,
      });
    } else if (item.kind === 'ceo') {
      const ceoActor: Actor = { id: 'ceo', name: '대표님', role: 'CEO', color: '#f59e0b', x: ceoPt.x, y: ceoPt.y };
      drawChibiActor(ctx, ceoActor, 99, scale * 1.04, t, {
        isHovered: Boolean(s.ceoHovered),
        isSelected: Boolean(s.secretary && s.secretary.mode === 'reporting'),
        isSpeaking: false,
        dimmed: false,
        isMoving: false,
      });
      // 대표님 왕관 아이콘
      ctx.save();
      ctx.font = `${Math.round(13 * scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('👑', ceoPt.x, ceoPt.y - 36 * scale);
      ctx.restore();
    } else if (item.kind === 'sec' && s.secretary) {
      const sec = s.secretary;
      const secActor: Actor = { id: 'secretary', name: sec.name, role: sec.role, color: '#4f46e5', x: sec.x, y: sec.y };
      const isMoving = Math.hypot(sec.vx, sec.vy) > 0.35;
      drawChibiActor(ctx, secActor, 100, scale * 1.02, t, {
        isHovered: Boolean(s.secretaryHovered),
        isSelected: sec.mode === 'reporting',
        isSpeaking: sec.mode === 'reporting' || sec.mode === 'walking_to_ceo',
        dimmed: false,
        isMoving,
      });
      // 비서 손에 든 보고서 클립보드
      ctx.save();
      ctx.fillStyle = '#92400e';
      roundRectPath(ctx, sec.x + 7 * scale, sec.y - 10 * scale, 7 * scale, 9 * scale, 1.5 * scale);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sec.x + 8.2 * scale, sec.y - 8.5 * scale, 4.6 * scale, 6.2 * scale);
      ctx.restore();
    }
  }

  // 4. 이름/상태 플로팅 필 배지
  for (const item of drawables) {
    if (item.kind === 'emp') {
      const { a } = item;
      const team = a.team ?? teamForId(a.id);
      const dimmed = activeTeam !== 'all' && activeTeam !== team;
      drawNamePill(ctx, a, scale, {
        isHovered: s.hoveredId === a.id,
        isSelected: s.selectedId === a.id,
        isSpeaking: s.speakingId === a.id,
        dimmed,
        meeting: s.meeting,
      });
    } else if (item.kind === 'ceo') {
      const ceoActor: Actor = { id: 'ceo', name: '👑 대표님', role: 'CEO 자리', color: '#f59e0b', x: ceoPt.x, y: ceoPt.y };
      drawNamePill(ctx, ceoActor, scale, {
        isHovered: Boolean(s.ceoHovered),
        isSelected: true,
        isSpeaking: false,
        dimmed: false,
        meeting: false,
      });
    } else if (item.kind === 'sec' && s.secretary) {
      const sec = s.secretary;
      const secActor: Actor = { id: 'secretary', name: `📋 ${sec.name}`, role: sec.role, color: '#4f46e5', x: sec.x, y: sec.y };
      drawNamePill(ctx, secActor, scale, {
        isHovered: Boolean(s.secretaryHovered),
        isSelected: sec.mode === 'reporting',
        isSpeaking: sec.mode === 'walking_to_ceo' || sec.mode === 'reporting',
        dimmed: false,
        meeting: sec.mode !== 'idle',
      });
    }
  }

  // 5. 말풍선 (맨 위에 그려서 가려지지 않게)
  for (const a of s.actors) {
    const text = s.bubbles[a.id];
    if (!text) continue;
    drawSpeechBubble(ctx, a, text, w, scale);
  }
  if (s.secretary && s.secretary.bubble) {
    const sec = s.secretary;
    const bubbleText = sec.bubble;
    if (bubbleText) {
      drawSpeechBubble(
        ctx,
        { id: 'secretary', name: sec.name, role: sec.role, color: '#4f46e5', x: sec.x, y: sec.y },
        bubbleText,
        w,
        scale
      );
    }
  }
}
