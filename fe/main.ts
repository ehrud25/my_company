import {
  ceoSeat,
  colorFor,
  computeSceneRect,
  layoutSeats,
  meetingSeats,
  normToCanvas,
  RECEPTION_PENGUIN_NORM,
  renderOffice,
  secretaryIdleSeat,
  secretaryReportSeat,
  teamForId,
  type Actor,
  type OfficeState,
  type TeamKey,
} from './office';

type Emp = {
  id: string;
  name: string;
  role: string;
  model: string;
  years: number;
  bio: string;
  career: string[];
  style: string;
};

type SecretaryBriefing = {
  proposalId?: string;
  title: string;
  secretaryName: string;
  secretaryRole: string;
  greeting: string;
  summary: string;
  highlights: string[];
  recommendation: string;
  createdAt: string;
};

type Ev = {
  type: 'phase' | 'speak' | 'done' | 'error' | 'briefing';
  phase?: string;
  employeeId?: string;
  text?: string;
  proposalId?: string;
  briefing?: SecretaryBriefing;
};

type InboxSummary = { id: string; title: string; createdAt: string };
type ProposalDetail = { title?: string; createdAt?: string; markdown: string; sources?: { title: string; url: string }[] };
type DrawerTab = 'inbox' | 'roster' | 'log';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const stage = $('stage');
const canvas = $<HTMLCanvasElement>('office');
const ctx = canvas.getContext('2d')!;
const startBtn = $<HTMLButtonElement>('start');
const startLabel = $('start-label');
const statusEl = $('status');
const statusDot = $('status-dot');
const statusChip = $('status-chip');
const tickerText = $('ticker-text');
const phasePill = $('phase-pill');
const profilePopover = $('profile-popover');
const briefingCard = $('briefing-card');
const briefingBtn = $<HTMLButtonElement>('briefing-btn');
const askForm = $<HTMLFormElement>('ask-form');
const askInput = $<HTMLInputElement>('ask-input');
const askSend = $<HTMLButtonElement>('ask-send');
const askSendLabel = $('ask-send-label');
const drawer = $('drawer');
const drawerBackdrop = $('drawer-backdrop');
const drawerTitle = $('drawer-title');
const toastEl = $('toast');

const state: OfficeState = {
  w: 1280,
  h: 720,
  actors: [],
  bubbles: {},
  meeting: false,
  phase: undefined,
  speakingId: null,
  hoveredId: null,
  selectedId: null,
  activeTeam: 'all',
  bgImage: null,
  time: 0,
  secretary: {
    name: '김서연',
    role: '대표 비서',
    x: 460,
    y: 520,
    vx: 0,
    vy: 0,
    mode: 'idle',
  },
  ceoHovered: false,
  secretaryHovered: false,
};

type ChatTurn = { role: 'ceo' | 'secretary'; text: string };
type ChatEntry = { role: 'ceo' | 'secretary' | 'typing' | 'err'; text: string; retryMessage?: string };

let emps: Emp[] = [];
let latestInbox: InboxSummary[] = [];
let pendingBriefing: SecretaryBriefing | null = null;
let briefingBusy = false;
let chatBusy = false;
let cardMode: 'summary' | 'chat' = 'summary';
let cardWide = false;
const chatHistory: ChatTurn[] = [];
const chatEntries: ChatEntry[] = [];
let es: EventSource | null = null;
let startingMeeting = false;
let activeProposalId: string | null = null;
let toastTimer: number | null = null;
const meetingLogs: { kind: 'phase' | 'speak' | 'done' | 'error'; speaker?: string; color?: string; text: string }[] = [];

const api = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const r = await fetch(url, init);
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body?.error ?? `HTTP ${r.status}`);
  }
  return r.json();
};

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2800);
}

function setStatus(text: string, mode: 'idle' | 'live' | 'err' = 'idle') {
  statusEl.textContent = text;
  statusDot.className = `dot ${mode}`;
  statusChip.className = `status-chip${mode === 'idle' ? '' : ` ${mode}`}`;
  tickerText.textContent = text;
  tickerText.className = mode === 'err' ? 'err' : '';
}

function setPhase(phase?: string) {
  state.phase = phase;
  if (phase) {
    phasePill.textContent = phase;
    phasePill.classList.add('visible');
  } else {
    phasePill.classList.remove('visible');
  }
}

/* ── Responsive HiDPI Canvas Sizing ── */
function resizeCanvas() {
  const rect = stage.getBoundingClientRect();
  const w = Math.max(320, Math.round(rect.width));
  const h = Math.max(240, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const prevW = state.w || w;
  const prevH = state.h || h;
  state.w = w;
  state.h = h;

  // 창 크기 변경 시 캐릭터 좌표 비율 보정
  if (prevW !== w || prevH !== h) {
    if (state.actors.length > 0) {
      const targets = moveTargets();
      state.actors.forEach((a, i) => {
        if (targets[i]) {
          a.x = targets[i].x;
          a.y = targets[i].y;
        }
      });
    }
    if (state.secretary) {
      const secPt =
        state.secretary.mode === 'reporting'
          ? secretaryReportSeat(w, h)
          : secretaryIdleSeat(w, h);
      if (state.secretary.mode === 'idle' || state.secretary.mode === 'reporting') {
        state.secretary.x = secPt.x;
        state.secretary.y = secPt.y;
      }
    }
  }
}

function moveTargets() {
  return state.meeting
    ? meetingSeats(state.actors.length, state.w, state.h)
    : layoutSeats(state.actors.length, state.w, state.h);
}

function frame(now: number) {
  state.time = now;
  const targets = moveTargets();
  state.actors.forEach((a, i) => {
    const target = targets[i];
    if (!target) return;
    const dx = (target.x - a.x) * 0.075;
    const dy = (target.y - a.y) * 0.075;
    a.vx = dx;
    a.vy = dy;
    a.x += dx;
    a.y += dy;
  });

  // 비서 이동 상태 머신 (대표님 자리로 보고 이동 / 자리 복귀)
  if (state.secretary) {
    const sec = state.secretary;
    if (sec.mode === 'walking_to_ceo') {
      const dest = secretaryReportSeat(state.w, state.h);
      const dx = (dest.x - sec.x) * 0.055;
      const dy = (dest.y - sec.y) * 0.055;
      sec.vx = dx;
      sec.vy = dy;
      sec.x += dx;
      sec.y += dy;
      if (Math.hypot(dest.x - sec.x, dest.y - sec.y) < 8) {
        sec.x = dest.x;
        sec.y = dest.y;
        sec.vx = 0;
        sec.vy = 0;
        sec.mode = 'reporting';
        if (pendingBriefing) {
          sec.bubble = `대표님, 「${pendingBriefing.title}」 핵심 정리해 보고드립니다!`;
          renderBriefingCard(pendingBriefing);
        } else {
          renderBriefingCard(null);
        }
      }
    } else if (sec.mode === 'returning') {
      const home = secretaryIdleSeat(state.w, state.h);
      const dx = (home.x - sec.x) * 0.06;
      const dy = (home.y - sec.y) * 0.06;
      sec.vx = dx;
      sec.vy = dy;
      sec.x += dx;
      sec.y += dy;
      if (Math.hypot(home.x - sec.x, home.y - sec.y) < 6) {
        sec.x = home.x;
        sec.y = home.y;
        sec.vx = 0;
        sec.vy = 0;
        sec.mode = 'idle';
        sec.bubble = undefined;
      }
    } else {
      sec.vx = 0;
      sec.vy = 0;
    }
  }

  renderOffice(ctx, state);
  requestAnimationFrame(frame);
}

/* ── Safe Markdown Renderer (XSS-safe DOM nodes) ── */
function renderMarkdown(container: HTMLElement, md: string) {
  container.replaceChildren();
  const lines = (md ?? '').split(/\r?\n/);
  let listEl: HTMLUListElement | null = null;

  const flushList = () => {
    if (listEl) {
      container.append(listEl);
      listEl = null;
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith('### ')) {
      flushList();
      const h = document.createElement('h3');
      h.textContent = line.slice(4);
      container.append(h);
    } else if (line.startsWith('## ')) {
      flushList();
      const h = document.createElement('h2');
      h.textContent = line.slice(3);
      container.append(h);
    } else if (line.startsWith('# ')) {
      flushList();
      const h = document.createElement('h1');
      h.textContent = line.slice(2);
      container.append(h);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!listEl) listEl = document.createElement('ul');
      const li = document.createElement('li');
      li.textContent = line.slice(2).replace(/\*\*(.*?)\*\*/g, '$1');
      listEl.append(li);
    } else {
      flushList();
      const p = document.createElement('p');
      p.textContent = line.replace(/\*\*(.*?)\*\*/g, '$1');
      container.append(p);
    }
  }
  flushList();
}

/* ── Employee Profile Popover ── */
function showProfile(emp: Emp) {
  const actor = state.actors.find((a) => a.id === emp.id);
  state.selectedId = emp.id;

  const modelClass = emp.model === 'claude' ? 'claude' : 'gemini';
  const modelName = emp.model === 'claude' ? 'Claude' : 'Gemini';

  profilePopover.replaceChildren();

  const head = document.createElement('div');
  head.className = 'profile-head';

  const titleRow = document.createElement('div');
  titleRow.className = 'profile-title-row';

  const avatar = document.createElement('div');
  avatar.className = 'avatar-badge';
  avatar.style.background = actor?.color ?? '#2563eb';
  avatar.textContent = emp.name?.slice(0, 1) ?? '?';

  const metaWrap = document.createElement('div');
  const h3 = document.createElement('h3');
  h3.className = 'profile-name';
  h3.textContent = emp.name ?? '-';

  const meta = document.createElement('div');
  meta.className = 'profile-meta';

  const roleTag = document.createElement('span');
  roleTag.className = 'meta-tag';
  roleTag.textContent = `${emp.role ?? '-'} · ${emp.years ?? 0}년차`;

  const modelTag = document.createElement('span');
  modelTag.className = `meta-tag ${modelClass}`;
  modelTag.textContent = modelName;

  meta.append(roleTag, modelTag);
  metaWrap.append(h3, meta);
  titleRow.append(avatar, metaWrap);

  const closeBtn = document.createElement('button');
  closeBtn.className = 'icon-close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '프로필 닫기');
  closeBtn.textContent = '✕';
  closeBtn.onclick = closeProfile;

  head.append(titleRow, closeBtn);

  const bio = document.createElement('p');
  bio.className = 'profile-bio';
  bio.textContent = emp.bio ?? '-';

  const careerLabel = document.createElement('p');
  careerLabel.className = 'profile-section-label';
  careerLabel.textContent = '주요 경력';

  const ul = document.createElement('ul');
  ul.className = 'career-list';
  for (const item of emp.career ?? []) {
    const li = document.createElement('li');
    li.textContent = item;
    ul.append(li);
  }

  const styleQuote = document.createElement('p');
  styleQuote.className = 'style-quote';
  styleQuote.textContent = emp.style ?? '-';

  profilePopover.append(head, bio, careerLabel, ul, styleQuote);
  profilePopover.classList.add('open');
}

function closeProfile() {
  state.selectedId = null;
  profilePopover.classList.remove('open');
}

/* ── Client-side Inbox Briefing Fallback (404-safe when backend not restarted) ── */
function buildClientBriefing(id: string, p: ProposalDetail, totalCount: number): SecretaryBriefing {
  const sections = new Map<string, string[]>();
  let current = '개요';
  for (const raw of (p.markdown ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('|')) continue;
    const hMatch = line.match(/^#{2,3}\s+(.+)$/);
    if (hMatch) {
      current = hMatch[1].trim();
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    if (line.startsWith('# ')) continue;
    const clean = line.replace(/^[-*]\s+/, '').replace(/^\d+\.\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1').trim();
    if (!clean) continue;
    const arr = sections.get(current) ?? [];
    arr.push(clean);
    sections.set(current, arr);
  }
  const findSec = (kw: string) => {
    for (const [k, v] of sections.entries()) {
      if (k.includes(kw) && v.length > 0) return v;
    }
    return [];
  };
  const title = p.title || (p.markdown?.split('\n')[0] ?? '').replace(/^#+\s*/, '').trim() || '보관함 기획안';
  const summaryLines = findSec('요약');
  const allLines = [...sections.values()].flat();
  const summary =
    (summaryLines.length ? summaryLines.join(' ') : allLines.slice(0, 2).join(' ')).slice(0, 240) ||
    `「${title}」 문서가 보관함에 저장되어 있습니다.`;

  const highlights: string[] = [];
  const pick = (label: string, kw: string) => {
    const arr = findSec(kw);
    if (arr[0]) highlights.push(`[${label}] ${arr[0].slice(0, 110)}`);
  };
  pick('문제·고객', '문제');
  pick('수익모델', '수익');
  pick('MVP 범위', '개발');
  pick('핵심 리스크', '리스크');
  if (highlights.length === 0) {
    highlights.push(...allLines.slice(0, 3).map((l) => l.slice(0, 100)));
  }
  if (highlights.length === 0) {
    highlights.push(`참고 출처 ${p.sources?.length ?? 0}건이 포함되어 있습니다.`);
  }
  const nextSteps = findSec('다음 단계');
  const recommendation =
    nextSteps[0]?.slice(0, 140) ||
    '전체 기획안 원문을 검토하신 뒤 다음 단계 진행 여부를 지시해 주세요.';

  const countNote = totalCount > 1 ? ` (보관함 총 ${totalCount}건 중 선택 문서)` : '';
  return {
    proposalId: id,
    title,
    secretaryName: '김서연',
    secretaryRole: '대표 비서',
    greeting: `대표님, 보관함에 있는 「${title}」 내용을 정리해 보고드립니다.${countNote}`,
    summary,
    highlights: highlights.slice(0, 4),
    recommendation,
    createdAt: p.createdAt ?? new Date().toISOString(),
  };
}

const QUICK_QUESTIONS = [
  '보관함 기획안 핵심만 쉽게 설명해줘',
  '가장 먼저 검증할 리스크 3가지는?',
  '지금 바로 실행할 1주차 액션 짜줘',
];

function setChatLoading(busy: boolean) {
  chatBusy = busy;
  askInput.disabled = busy;
  askSend.disabled = busy;
  askSend.classList.toggle('loading', busy);
  askSendLabel.textContent = busy ? '응답 중' : '보내기';
}

async function sendSecretaryQuestion(rawMessage: string) {
  const message = rawMessage.trim();
  if (!message || chatBusy) return;

  setChatLoading(true);
  closeDrawer();
  closeProfile();

  // 비서가 대표님 자리로 이동 (이미 보고 중이면 제자리에서 즉시 응답)
  if (state.secretary) {
    if (state.secretary.mode !== 'reporting') {
      state.secretary.mode = 'walking_to_ceo';
    }
    state.secretary.bubble = '잠시만요 대표님, Claude CLI로 확인해 드리겠습니다…';
  }

  chatModeSwitch('chat');
  chatEntries.push({ role: 'ceo', text: message });
  chatEntries.push({ role: 'typing', text: '김서연 비서가 Claude CLI로 답변을 정리하고 있습니다…' });
  renderBriefingCard(pendingBriefing);

  const proposalId = pendingBriefing?.proposalId ?? activeProposalId ?? latestInbox[0]?.id;

  try {
    const res = await api<{ reply: string; source?: string }>('/api/secretary/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history: chatHistory.slice(-10),
        proposalId,
      }),
    });

    // 타이핑 버블 제거 후 실제 답변 추가
    if (chatEntries.at(-1)?.role === 'typing') chatEntries.pop();
    chatHistory.push({ role: 'ceo', text: message });
    chatHistory.push({ role: 'secretary', text: res.reply });
    chatEntries.push({ role: 'secretary', text: res.reply });

    if (state.secretary) {
      state.secretary.bubble = res.reply.slice(0, 75) + (res.reply.length > 75 ? '…' : '');
    }
    setChatLoading(false);
    renderBriefingCard(pendingBriefing, true);
    refreshUsage();
  } catch (err) {
    if (chatEntries.at(-1)?.role === 'typing') chatEntries.pop();
    const errMsg = (err as Error).message;
    chatEntries.push({
      role: 'err',
      text: `답변을 받아오지 못했습니다: ${errMsg} (npm run dev 서버가 최신 상태인지 확인해 주세요)`,
      retryMessage: message,
    });
    if (state.secretary) {
      state.secretary.bubble = '죄송합니다 대표님, 연결에 문제가 생겼습니다.';
    }
    setChatLoading(false);
    renderBriefingCard(pendingBriefing, true);
  } finally {
    if (chatBusy) setChatLoading(false);
  }
}

/** **강조** 문법만 안전하게 <strong> DOM 노드로 변환 (XSS-safe). */
function appendRichText(el: HTMLElement, text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const strong = document.createElement('strong');
      strong.textContent = part.slice(2, -2);
      el.append(strong);
    } else if (part) {
      el.append(document.createTextNode(part));
    }
  }
}

function chatModeSwitch(mode: 'summary' | 'chat') {
  cardMode = mode;
}

/* ── Secretary Executive Briefing & Chat Card ── */
function renderBriefingCard(b: SecretaryBriefing | null, focusInline = false) {
  briefingCard.replaceChildren();
  briefingCard.classList.toggle('wide', cardWide);
  if (!b) cardMode = 'chat';

  const banner = document.createElement('div');
  banner.className = 'briefing-banner';

  const left = document.createElement('div');
  left.className = 'profile-title-row';

  const avatar = document.createElement('div');
  avatar.className = 'avatar-badge';
  avatar.style.background = '#4f46e5';
  avatar.textContent = (b?.secretaryName ?? '김').slice(0, 1);

  const info = document.createElement('div');
  const title = document.createElement('h3');
  title.className = 'profile-name';
  title.textContent = `${b?.secretaryName ?? '김서연'} · ${b?.secretaryRole ?? '대표 비서'}`;
  const badgeRow = document.createElement('div');
  badgeRow.className = 'profile-meta';
  const badge = document.createElement('span');
  badge.className = 'briefing-badge';
  badge.textContent = latestInbox.length > 1 ? `📋 보관함 ${latestInbox.length}건` : '📋 대표님 전담 비서';
  const cliBadge = document.createElement('span');
  cliBadge.className = 'cli-pill';
  cliBadge.textContent = '● Claude CLI';
  badgeRow.append(badge, cliBadge);
  info.append(title, badgeRow);
  left.append(avatar, info);

  const rightBtns = document.createElement('div');
  rightBtns.className = 'banner-actions';

  const wideBtn = document.createElement('button');
  wideBtn.className = 'btn-ghost';
  wideBtn.type = 'button';
  wideBtn.style.padding = '5px 10px';
  wideBtn.style.fontSize = '12px';
  wideBtn.textContent = cardWide ? '기본 크기' : '⤢ 넓게 보기';
  wideBtn.onclick = () => {
    cardWide = !cardWide;
    renderBriefingCard(pendingBriefing, cardMode === 'chat');
  };

  const closeBtn = document.createElement('button');
  closeBtn.className = 'icon-close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '보고 닫기');
  closeBtn.textContent = '✕';
  closeBtn.onclick = dismissBriefing;

  rightBtns.append(wideBtn, closeBtn);
  banner.append(left, rightBtns);
  briefingCard.append(banner);

  // 상단 2-탭 전환 (요약 보고 vs 비서와 대화 — 이중 스크롤 제거!)
  if (b) {
    const modeTabs = document.createElement('div');
    modeTabs.className = 'card-mode-tabs';

    const chatTab = document.createElement('button');
    chatTab.type = 'button';
    chatTab.className = `card-mode-tab${cardMode === 'chat' ? ' active' : ''}`;
    const msgCount = chatHistory.length > 0 ? ` (${Math.ceil(chatHistory.length / 2)})` : '';
    chatTab.textContent = `💬 비서와 대화${msgCount}`;
    chatTab.onclick = () => {
      cardMode = 'chat';
      renderBriefingCard(pendingBriefing, true);
    };

    const sumTab = document.createElement('button');
    sumTab.type = 'button';
    sumTab.className = `card-mode-tab${cardMode === 'summary' ? ' active' : ''}`;
    sumTab.textContent = '📋 보관함 요약 보고';
    sumTab.onclick = () => {
      cardMode = 'summary';
      renderBriefingCard(pendingBriefing, false);
    };

    modeTabs.append(chatTab, sumTab);
    briefingCard.append(modeTabs);
  }

  // ── 탭 1: 보관함 요약 보고 ──
  if (b && cardMode === 'summary') {
    const body = document.createElement('div');
    body.className = 'card-scroll-body';

    if (latestInbox.length > 1) {
      const docTabsEl = document.createElement('div');
      docTabsEl.className = 'briefing-doc-tabs';
      latestInbox.slice(0, 5).forEach((item, idx) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = `briefing-doc-tab${item.id === b.proposalId ? ' active' : ''}`;
        tab.textContent = `${idx + 1}. ${item.title}`;
        tab.title = item.title;
        tab.onclick = () => requestBriefingForProposal(item.id, false);
        docTabsEl.append(tab);
      });
      body.append(docTabsEl);
    }

    const greeting = document.createElement('p');
    greeting.className = 'briefing-greeting';
    greeting.textContent = b.greeting ?? '대표님, 보관함 문서를 정리해 보고드립니다.';

    const docTitle = document.createElement('h4');
    docTitle.className = 'briefing-doc-title';
    docTitle.textContent = b.title ?? '신규 기획안';

    const summary = document.createElement('p');
    summary.className = 'briefing-summary';
    summary.textContent = b.summary ?? '-';

    const hlLabel = document.createElement('p');
    hlLabel.className = 'profile-section-label';
    hlLabel.textContent = '핵심 포인트';

    const ul = document.createElement('ul');
    ul.className = 'briefing-highlights';
    for (const h of b.highlights ?? []) {
      const li = document.createElement('li');
      li.textContent = `• ${h}`;
      ul.append(li);
    }

    const rec = document.createElement('p');
    rec.className = 'briefing-rec';
    rec.textContent = `💡 비서 제안: ${b.recommendation ?? '원문을 검토해 주세요.'}`;

    const actions = document.createElement('div');
    actions.className = 'briefing-actions';

    const askBtn = document.createElement('button');
    askBtn.className = 'btn-primary';
    askBtn.type = 'button';
    askBtn.textContent = '💬 이 문서로 비서와 대화하기';
    askBtn.onclick = () => {
      cardMode = 'chat';
      renderBriefingCard(pendingBriefing, true);
    };

    const viewFullBtn = document.createElement('button');
    viewFullBtn.className = 'btn-ghost';
    viewFullBtn.type = 'button';
    viewFullBtn.textContent = '원문 보기';
    viewFullBtn.onclick = () => {
      if (b.proposalId) activeProposalId = b.proposalId;
      briefingCard.classList.remove('open');
      openDrawer('inbox');
      if (b.proposalId) loadProposalDetail(b.proposalId);
    };

    const doneBtn = document.createElement('button');
    doneBtn.className = 'btn-ghost';
    doneBtn.type = 'button';
    doneBtn.textContent = '복귀';
    doneBtn.onclick = dismissBriefing;

    actions.append(askBtn, viewFullBtn, doneBtn);
    body.append(greeting, docTitle, summary, hlLabel, ul, rec, actions);
    briefingCard.append(body);
    briefingCard.classList.add('open');
    return;
  }

  // ── 탭 2: 비서와의 티키타카 대화 (카드 전체 높이 활용!) ──
  const chatSec = document.createElement('div');
  chatSec.className = 'chat-section';

  const chatHead = document.createElement('div');
  chatHead.className = 'chat-section-head';
  const chatLabel = document.createElement('span');
  chatLabel.className = 'profile-section-label';
  chatLabel.style.margin = '0';
  chatLabel.textContent = b ? `참고 문서: ${b.title}` : '비서와 자유롭게 대화하세요';
  chatHead.append(chatLabel);

  if (chatEntries.length > 0) {
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn-ghost';
    clearBtn.style.padding = '3px 9px';
    clearBtn.style.fontSize = '11.5px';
    clearBtn.textContent = '새 대화';
    clearBtn.onclick = () => {
      chatHistory.length = 0;
      chatEntries.length = 0;
      renderBriefingCard(pendingBriefing, true);
    };
    chatHead.append(clearBtn);
  }
  chatSec.append(chatHead);

  const thread = document.createElement('div');
  thread.className = 'chat-thread';

  if (chatEntries.length === 0) {
    const chips = document.createElement('div');
    chips.className = 'quick-prompts';
    for (const q of QUICK_QUESTIONS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'quick-chip';
      chip.textContent = q;
      chip.disabled = chatBusy;
      chip.onclick = () => sendSecretaryQuestion(q);
      chips.append(chip);
    }
    thread.append(chips);
  } else {
    for (const entry of chatEntries) {
      const msg = document.createElement('div');
      msg.className = `chat-msg ${entry.role}`;
      if (entry.role === 'secretary') {
        appendRichText(msg, entry.text);
      } else {
        msg.textContent = entry.text;
      }
      if (entry.role === 'err' && entry.retryMessage) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn-ghost';
        retry.style.marginTop = '6px';
        retry.style.padding = '4px 10px';
        retry.style.fontSize = '12px';
        retry.textContent = '다시 시도';
        const retryText = entry.retryMessage;
        retry.onclick = () => sendSecretaryQuestion(retryText);
        msg.append(document.createElement('br'), retry);
      }
      thread.append(msg);
    }
  }
  chatSec.append(thread);

  // 카드 하단 고정 입력창
  const inlineForm = document.createElement('form');
  inlineForm.className = 'inline-chat-form';
  inlineForm.autocomplete = 'off';
  const inlineInput = document.createElement('input');
  inlineInput.type = 'text';
  inlineInput.maxLength = 2000;
  inlineInput.disabled = chatBusy;
  inlineInput.placeholder = '이어서 물어보기… (Enter)';
  const inlineBtn = document.createElement('button');
  inlineBtn.type = 'submit';
  inlineBtn.className = 'btn-primary';
  inlineBtn.disabled = chatBusy;
  inlineBtn.textContent = chatBusy ? '…' : '전송';
  inlineForm.onsubmit = (e) => {
    e.preventDefault();
    const val = inlineInput.value;
    inlineInput.value = '';
    sendSecretaryQuestion(val);
  };
  inlineForm.append(inlineInput, inlineBtn);
  chatSec.append(inlineForm);

  briefingCard.append(chatSec);
  briefingCard.classList.add('open');
  thread.scrollTop = thread.scrollHeight;
  if (focusInline && !chatBusy) {
    inlineInput.focus();
  }
}

function dismissBriefing() {
  briefingCard.classList.remove('open');
  if (state.secretary && state.secretary.mode !== 'idle') {
    state.secretary.mode = 'returning';
    state.secretary.bubble = '알겠습니다, 대표님!';
    showToast('📋 김서연 비서가 자리로 복귀합니다.');
  }
}

function sendSecretaryToCeo(briefing: SecretaryBriefing, walk = true) {
  pendingBriefing = briefing;
  cardMode = 'summary';
  closeDrawer();
  closeProfile();
  if (!walk && state.secretary && state.secretary.mode === 'reporting') {
    state.secretary.bubble = `대표님, 「${briefing.title}」 핵심 정리해 보고드립니다!`;
    renderBriefingCard(briefing);
    return;
  }
  briefingCard.classList.remove('open');
  if (state.secretary) {
    state.secretary.mode = 'walking_to_ceo';
    state.secretary.bubble = '대표님께 보관함 문서 보고 드리러 갑니다!';
  }
  setStatus(`비서 최종 보고: 「${briefing.title}」`, 'live');
  showToast('📋 김서연 비서가 대표님 자리로 보고하러 이동합니다.');
}

async function requestBriefingForProposal(proposalId: string, walk = true) {
  if (briefingBusy) return;
  briefingBusy = true;
  briefingBtn.disabled = true;
  try {
    showToast('📋 비서가 보관함 문서를 정리하고 있습니다…');
    let briefing: SecretaryBriefing;
    try {
      briefing = await api<SecretaryBriefing>(`/api/inbox/${encodeURIComponent(proposalId)}/briefing`, {
        method: 'POST',
      });
    } catch {
      // 서버 재시작 전이거나 브리핑 라우트가 404여도 기존 GET /api/inbox/:id 로 실제 문서를 읽어 보고 생성
      const full = await api<ProposalDetail>(`/api/inbox/${encodeURIComponent(proposalId)}`);
      briefing = buildClientBriefing(proposalId, full, latestInbox.length);
    }
    sendSecretaryToCeo(briefing, walk);
    refreshUsage();
  } catch (err) {
    showToast(`⚠️ 보관함 문서를 불러오지 못했습니다: ${(err as Error).message}`);
  } finally {
    briefingBusy = false;
    briefingBtn.disabled = false;
  }
}

/* ── Drawer Navigation ── */
const DRAWER_TITLES: Record<DrawerTab, string> = {
  inbox: '대표 보고함',
  roster: '직원 명부',
  log: '실시간 회의 로그',
};

function openDrawer(tab: DrawerTab) {
  drawerTitle.textContent = DRAWER_TITLES[tab];
  document.querySelectorAll<HTMLElement>('.drawer-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `panel-${tab}`);
  });
  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  drawer.classList.add('open');
  drawerBackdrop.classList.add('open');
  if (tab === 'inbox') refreshInbox();
  if (tab === 'roster') renderRoster();
  if (tab === 'log') renderMeetingLog();
}

function closeDrawer() {
  drawer.classList.remove('open');
  drawerBackdrop.classList.remove('open');
  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === 'office');
  });
}

/* ── Roster Panel ── */
function renderRoster() {
  const list = $('roster-list');
  list.replaceChildren();
  if (!emps.length) {
    const empty = document.createElement('div');
    empty.className = 'state-box';
    empty.textContent = '등록된 직원이 없습니다.';
    list.append(empty);
    return;
  }
  for (const emp of emps) {
    const actor = state.actors.find((a) => a.id === emp.id);
    const card = document.createElement('div');
    card.className = 'roster-card';
    card.onclick = () => {
      closeDrawer();
      showProfile(emp);
    };

    const avatar = document.createElement('div');
    avatar.className = 'avatar-badge';
    avatar.style.background = actor?.color ?? '#2563eb';
    avatar.textContent = emp.name?.slice(0, 1) ?? '?';

    const info = document.createElement('div');
    info.className = 'roster-info';
    const name = document.createElement('div');
    name.className = 'roster-name';
    name.textContent = `${emp.name} · ${emp.role}`;
    const bio = document.createElement('div');
    bio.className = 'roster-bio';
    bio.textContent = emp.bio ?? '-';
    info.append(name, bio);

    const tag = document.createElement('span');
    tag.className = `meta-tag ${emp.model === 'claude' ? 'claude' : 'gemini'}`;
    tag.textContent = emp.model === 'claude' ? 'Claude' : 'Gemini';

    card.append(avatar, info, tag);
    list.append(card);
  }
}

/* ── Meeting Log Panel ── */
function renderMeetingLog() {
  const el = $('meeting-log');
  el.replaceChildren();
  if (!meetingLogs.length) {
    const empty = document.createElement('div');
    empty.className = 'state-box';
    empty.textContent = '아직 진행 중인 회의 기록이 없습니다. 하단 "회의 시작" 버튼을 눌러 회의를 열어보세요.';
    el.append(empty);
    return;
  }
  for (const item of meetingLogs) {
    const row = document.createElement('div');
    row.className = `log-entry ${item.kind === 'phase' ? 'phase' : item.kind === 'error' ? 'error' : ''}`;
    if (item.speaker) {
      const sp = document.createElement('div');
      sp.className = 'log-speaker';
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = item.color ?? '#2563eb';
      sp.append(dot, document.createTextNode(item.speaker));
      row.append(sp);
    }
    const body = document.createElement('div');
    body.textContent = item.text;
    row.append(body);
    el.append(row);
  }
}

/* ── Inbox Panel (Loading / Empty / Error + Retry) ── */
async function loadProposalDetail(id: string) {
  activeProposalId = id;
  document.querySelectorAll<HTMLElement>('.inbox-item').forEach((el) => {
    el.classList.toggle('active', el.dataset.id === id);
  });

  const wrap = $('doc-wrap');
  wrap.replaceChildren();
  const loading = document.createElement('div');
  loading.className = 'state-box';
  loading.textContent = '기획안을 불러오는 중…';
  wrap.append(loading);

  try {
    const full = await api<ProposalDetail>(`/api/inbox/${encodeURIComponent(id)}`);
    wrap.replaceChildren();
    const toolbar = document.createElement('div');
    toolbar.className = 'doc-toolbar';
    const docTag = document.createElement('span');
    docTag.className = 'profile-section-label';
    docTag.style.margin = '0';
    docTag.textContent = '기획안 원문';
    const askSecBtn = document.createElement('button');
    askSecBtn.className = 'btn-primary';
    askSecBtn.type = 'button';
    askSecBtn.style.padding = '6px 12px';
    askSecBtn.style.fontSize = '12px';
    askSecBtn.textContent = '📋 비서에게 요약 보고 받기';
    askSecBtn.onclick = () => requestBriefingForProposal(id);
    toolbar.append(docTag, askSecBtn);

    const viewer = document.createElement('article');
    viewer.className = 'doc-viewer';
    viewer.append(toolbar);
    const mdBody = document.createElement('div');
    renderMarkdown(mdBody, full.markdown ?? '내용이 없습니다.');
    viewer.append(mdBody);

    if (full.sources?.length) {
      const srcBox = document.createElement('div');
      srcBox.className = 'sources-box';
      const label = document.createElement('p');
      label.className = 'profile-section-label';
      label.textContent = '참고 출처';
      srcBox.append(label);
      for (const s of full.sources) {
        const a = document.createElement('a');
        a.href = s.url ?? '#';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = `↗ ${s.title ?? s.url ?? '-'}`;
        srcBox.append(a);
      }
      viewer.append(srcBox);
    }
    wrap.append(viewer);
  } catch (err) {
    wrap.replaceChildren();
    const errBox = document.createElement('div');
    errBox.className = 'state-box err';
    errBox.textContent = `기획안을 불러오지 못했습니다: ${(err as Error).message}`;
    const retry = document.createElement('button');
    retry.className = 'btn-ghost';
    retry.type = 'button';
    retry.textContent = '다시 시도';
    retry.onclick = () => loadProposalDetail(id);
    errBox.append(document.createElement('br'), retry);
    wrap.append(errBox);
  }
}

async function refreshInbox() {
  const box = $('inbox');
  const wrap = $('doc-wrap');
  box.replaceChildren();
  const loading = document.createElement('div');
  loading.className = 'state-box';
  loading.textContent = '보고함을 불러오는 중…';
  box.append(loading);

  try {
    const list = await api<InboxSummary[]>('/api/inbox');
    latestInbox = list;
    $('inbox-count').textContent = String(list.length);
    box.replaceChildren();

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'state-box';
      empty.textContent = '아직 보고된 기획안이 없습니다. 하단 "회의 시작" 버튼을 눌러 첫 회의를 열어보세요.';
      box.append(empty);
      wrap.replaceChildren();
      return;
    }

    for (const p of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inbox-item${p.id === activeProposalId ? ' active' : ''}`;
      btn.dataset.id = p.id;
      btn.onclick = () => loadProposalDetail(p.id);

      const title = document.createElement('div');
      title.className = 'inbox-item-title';
      title.textContent = p.title ?? '무제 기획안';

      const date = document.createElement('div');
      date.className = 'inbox-item-date';
      date.textContent = p.createdAt ? new Date(p.createdAt).toLocaleString('ko-KR') : '-';

      btn.append(title, date);
      box.append(btn);
    }

    if (!activeProposalId && list[0]) {
      loadProposalDetail(list[0].id);
    }
  } catch (err) {
    box.replaceChildren();
    const errBox = document.createElement('div');
    errBox.className = 'state-box err';
    errBox.textContent = `보고함을 불러오지 못했습니다: ${(err as Error).message}`;
    const retry = document.createElement('button');
    retry.className = 'btn-ghost';
    retry.type = 'button';
    retry.textContent = '다시 시도';
    retry.onclick = () => refreshInbox();
    errBox.append(document.createElement('br'), retry);
    box.append(errBox);
  }
}

const refreshUsage = () =>
  api<{ calls: number }>('/api/usage')
    .then((u) => {
      $('usage').textContent = String(u?.calls ?? 0);
    })
    .catch(() => {});

/* ── SSE Meeting Stream ── */
function setMeetingBusy(busy: boolean) {
  startingMeeting = busy;
  startBtn.disabled = busy;
  startBtn.classList.toggle('loading', busy);
  startLabel.textContent = busy ? '회의 진행 중' : '회의 시작';
}

function onEvent(e: Ev) {
  if (e.type === 'phase') {
    const phase = e.phase ?? '진행';
    setPhase(phase);
    setStatus(`${phase} 단계 진행 중…`, 'live');
    meetingLogs.push({ kind: 'phase', text: `── ${phase} 단계 시작 ──` });
    renderMeetingLog();
  }
  if (e.type === 'speak' && e.employeeId) {
    const text = e.text ?? '';
    state.bubbles[e.employeeId] = text;
    state.speakingId = e.employeeId;
    const emp = emps.find((x) => x.id === e.employeeId);
    const actor = state.actors.find((x) => x.id === e.employeeId);
    const label = emp ? `${emp.name} (${emp.role})` : e.employeeId;
    setStatus(`${label}: ${text}`, 'live');
    meetingLogs.push({ kind: 'speak', speaker: label, color: actor?.color, text });
    renderMeetingLog();
  }
  if (e.type === 'done') {
    state.meeting = false;
    state.speakingId = null;
    state.bubbles = {};
    setPhase('최종 보고');
    const msg = `회의 완료: ${e.text ?? '신규 기획안'} — 비서가 정리 중…`;
    setStatus(msg, 'live');
    meetingLogs.push({ kind: 'done', text: msg });
    renderMeetingLog();
    window.setTimeout(() => {
      refreshInbox();
      refreshUsage();
    }, 300);
    return;
  }
  if (e.type === 'briefing' && e.briefing) {
    es?.close();
    es = null;
    setPhase(undefined);
    setMeetingBusy(false);
    meetingLogs.push({
      kind: 'speak',
      speaker: `${e.briefing.secretaryName} (${e.briefing.secretaryRole})`,
      color: '#4f46e5',
      text: e.briefing.summary,
    });
    renderMeetingLog();
    sendSecretaryToCeo(e.briefing);
    window.setTimeout(() => {
      refreshInbox();
      refreshUsage();
    }, 300);
    return;
  }
  if (e.type === 'error') {
    es?.close();
    es = null;
    state.meeting = false;
    state.speakingId = null;
    state.bubbles = {};
    setPhase(undefined);
    setMeetingBusy(false);
    const msg = `오류: ${e.text ?? '알 수 없는 오류'}`;
    setStatus(msg, 'err');
    meetingLogs.push({ kind: 'error', text: msg });
    showToast(`⚠️ ${msg}`);
    renderMeetingLog();
    window.setTimeout(() => {
      refreshInbox();
      refreshUsage();
    }, 300);
  }
}

startBtn.onclick = async () => {
  if (startingMeeting || startBtn.disabled) return; // 따닥(중복 클릭) 방어
  setMeetingBusy(true);
  try {
    await api('/api/meeting', { method: 'POST' });
    state.meeting = true;
    state.bubbles = {};
    state.speakingId = null;
    meetingLogs.length = 0;
    setPhase('수집');
    setStatus('회의를 시작합니다…', 'live');
    showToast('🏢 전 직원이 중앙 회의실로 모이고 있습니다!');
    es = new EventSource('/api/meeting/stream');
    es.onmessage = (m) => onEvent(JSON.parse(m.data));
    es.onerror = () => {
      // 스트림이 비정상 종료되면 안전하게 잠금 해제
      if (state.meeting && es?.readyState === EventSource.CLOSED) {
        state.meeting = false;
        setPhase(undefined);
        setMeetingBusy(false);
        setStatus('회의 스트림 연결이 종료되었습니다.', 'err');
      }
    };
  } catch (err) {
    setStatus((err as Error).message, 'err');
    setMeetingBusy(false);
  }
};

/* ── Canvas Hit-Testing (Hover & Click) ── */
function canvasPoint(ev: MouseEvent) {
  const r = canvas.getBoundingClientRect();
  return { x: ev.clientX - r.left, y: ev.clientY - r.top };
}

function hitActor(x: number, y: number): number {
  for (let i = state.actors.length - 1; i >= 0; i--) {
    const a = state.actors[i];
    if (Math.hypot(a.x - x, a.y - 8 - y) < 28) return i;
  }
  return -1;
}

canvas.addEventListener('mousemove', (ev) => {
  const { x, y } = canvasPoint(ev);
  const idx = hitActor(x, y);
  const ceo = ceoSeat(state.w, state.h);
  const hitCeo = Math.hypot(ceo.x - x, ceo.y - 8 - y) < 30;
  const hitSec = state.secretary ? Math.hypot(state.secretary.x - x, state.secretary.y - 8 - y) < 28 : false;

  state.hoveredId = idx >= 0 ? state.actors[idx].id : null;
  state.ceoHovered = hitCeo;
  state.secretaryHovered = hitSec;
  canvas.style.cursor = idx >= 0 || hitCeo || hitSec ? 'pointer' : 'default';
});

canvas.addEventListener('mouseleave', () => {
  state.hoveredId = null;
  state.ceoHovered = false;
  state.secretaryHovered = false;
});

async function triggerLatestBriefing() {
  // 보관함 최신 목록을 먼저 확인해 항상 보관함 실제 문서 기반으로 보고
  try {
    const list = await api<InboxSummary[]>('/api/inbox');
    latestInbox = list;
    $('inbox-count').textContent = String(list.length);
  } catch {
    // 기존 캐시 목록 사용
  }
  if (latestInbox.length > 0) {
    const targetId = activeProposalId && latestInbox.some((x) => x.id === activeProposalId)
      ? activeProposalId
      : latestInbox[0].id;
    await requestBriefingForProposal(targetId, true);
    return;
  }
  showToast('📋 김서연 비서: "대표님, 아직 보관함에 문서가 없습니다. 회의를 시작해 주세요!"');
}

canvas.addEventListener('click', (ev) => {
  const { x, y } = canvasPoint(ev);

  // 비서 클릭 시 보관함 문서 요약 보고
  if (state.secretary && Math.hypot(state.secretary.x - x, state.secretary.y - 8 - y) < 32) {
    triggerLatestBriefing();
    return;
  }

  // 대표님 자리 클릭 시 비서가 보관함 문서들을 가지고 와서 보고
  const ceo = ceoSeat(state.w, state.h);
  if (Math.hypot(ceo.x - x, ceo.y - 8 - y) < 36) {
    triggerLatestBriefing();
    return;
  }

  const idx = hitActor(x, y);
  if (idx >= 0 && emps[idx]) {
    showProfile(emps[idx]);
    return;
  }
  // 리셉션 펭귄 클릭 이스터에그
  const bg = state.bgImage;
  const rect = bg?.naturalWidth
    ? computeSceneRect(state.w, state.h, bg.naturalWidth, bg.naturalHeight)
    : computeSceneRect(state.w, state.h);
  const peng = normToCanvas(RECEPTION_PENGUIN_NORM.x, RECEPTION_PENGUIN_NORM.y, rect);
  if (Math.hypot(peng.x - x, peng.y - y) < 28) {
    showToast('🐧 안녕하세요 대표님! 오늘도 대박 사업 아이템 찾아드릴게요.');
    return;
  }
  closeProfile();
});

/* ── UI Controls Wiring ── */
document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    if (tab === 'office') {
      closeDrawer();
    } else if (tab === 'inbox' || tab === 'roster' || tab === 'log') {
      openDrawer(tab);
    }
  };
});

document.querySelectorAll<HTMLButtonElement>('.filter-pill').forEach((btn) => {
  btn.onclick = () => {
    const team = (btn.dataset.team ?? 'all') as TeamKey | 'all';
    state.activeTeam = team;
    document.querySelectorAll<HTMLButtonElement>('.filter-pill').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
  };
});

askForm.onsubmit = (e) => {
  e.preventDefault();
  const val = askInput.value;
  askInput.value = '';
  sendSecretaryQuestion(val);
};

briefingBtn.onclick = triggerLatestBriefing;
$('drawer-close').onclick = closeDrawer;
drawerBackdrop.onclick = closeDrawer;
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeDrawer();
    closeProfile();
    dismissBriefing();
  }
});

/* ── Bootstrap ── */
(async () => {
  resizeCanvas();
  if (state.secretary) {
    const startSec = secretaryIdleSeat(state.w, state.h);
    state.secretary.x = startSec.x;
    state.secretary.y = startSec.y;
  }
  window.addEventListener('resize', resizeCanvas);

  // 고해상도 아이소메트릭 배경 로드
  const img = new Image();
  img.src = '/office-bg.jpg';
  img.onload = () => {
    state.bgImage = img;
  };

  try {
    emps = await api<Emp[]>('/api/employees');
    const seats = layoutSeats(emps.length, state.w, state.h);
    state.actors = emps.map<Actor>((e, i) => ({
      id: e.id,
      name: e.name,
      role: e.role,
      model: e.model,
      team: teamForId(e.id),
      color: colorFor(i),
      x: seats[i].x,
      y: seats[i].y,
    }));
    $('emp-count').textContent = String(emps.length);
    $('claude-count').textContent = String(emps.filter((e) => e.model === 'claude').length);
    $('gemini-count').textContent = String(emps.filter((e) => e.model === 'gemini').length);
  } catch (err) {
    setStatus(`직원 정보를 불러오지 못했습니다: ${(err as Error).message}`, 'err');
    startBtn.disabled = true;
  }

  requestAnimationFrame(frame);
  refreshInbox();
  refreshUsage();
})();
