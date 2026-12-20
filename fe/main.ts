import { colorFor, layoutSeats, meetingSeats, renderOffice, type Actor, type OfficeState } from './office';

type Emp = { id: string; name: string; role: string; model: string; years: number; bio: string; career: string[]; style: string };
type Ev = { type: 'phase' | 'speak' | 'done' | 'error'; phase?: string; employeeId?: string; text?: string };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('office');
const ctx = canvas.getContext('2d')!;
const startBtn = $<HTMLButtonElement>('start');
const statusEl = $('status');

const state: OfficeState = { w: canvas.width, h: canvas.height, actors: [], bubbles: {}, meeting: false };
let emps: Emp[] = [];
let es: EventSource | null = null;

const setStatus = (t: string, err = false) => { statusEl.textContent = t; statusEl.className = err ? 'err' : ''; };
const api = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
  return r.json();
};

function moveTargets() {
  const targets = state.meeting ? meetingSeats(state.actors.length, state.w, state.h) : layoutSeats(state.actors.length, state.w, state.h);
  return targets;
}
function frame() {
  const t = moveTargets();
  state.actors.forEach((a, i) => { a.x += (t[i].x - a.x) * 0.08; a.y += (t[i].y - a.y) * 0.08; });
  renderOffice(ctx, state);
  requestAnimationFrame(frame);
}

function showCard(e: Emp) {
  const c = $('card');
  c.style.display = 'block';
  c.textContent = `${e.name} · ${e.role} (${e.years}년차, ${e.model})\n${e.bio}\n\n경력\n${e.career.map((x) => `• ${x}`).join('\n')}\n\n성향: ${e.style}`;
}
canvas.addEventListener('click', (ev) => {
  const r = canvas.getBoundingClientRect();
  const x = ((ev.clientX - r.left) * canvas.width) / r.width, y = ((ev.clientY - r.top) * canvas.height) / r.height;
  const hit = state.actors.findIndex((a) => Math.hypot(a.x - x, a.y + 5 - y) < 26);
  if (hit >= 0) showCard(emps[hit]);
});

async function refreshInbox() {
  const box = $('inbox');
  try {
    const list = await api<{ id: string; title: string; createdAt: string }[]>('/api/inbox');
    box.replaceChildren();
    if (!list.length) { box.innerHTML = '<span class="muted">아직 보고된 기획안이 없습니다.</span>'; return; }
    for (const p of list) {
      const d = document.createElement('div');
      d.className = 'item';
      d.textContent = `${p.title} (${new Date(p.createdAt).toLocaleString('ko-KR')})`;
      d.onclick = async () => {
        const full = await api<{ markdown: string; sources: { title: string; url: string }[] }>(`/api/inbox/${p.id}`);
        $('doc').textContent = `${full.markdown}\n\n— 출처 —\n${full.sources.map((s) => `${s.title}\n${s.url}`).join('\n')}`;
      };
      box.append(d);
    }
  } catch (e) { box.textContent = `보고함을 불러오지 못했습니다: ${(e as Error).message}`; }
}
const refreshUsage = () => api<{ calls: number }>('/api/usage').then((u) => ($('usage').textContent = String(u.calls))).catch(() => {});

function onEvent(e: Ev) {
  if (e.type === 'phase') setStatus(`${e.phase} 단계 진행 중…`);
  if (e.type === 'speak' && e.employeeId) state.bubbles[e.employeeId] = e.text ?? '';
  if (e.type === 'done' || e.type === 'error') {
    es?.close(); es = null;
    state.meeting = false; state.bubbles = {};
    startBtn.disabled = false;
    setStatus(e.type === 'done' ? `보고 완료: ${e.text}` : `오류: ${e.text}`, e.type === 'error');
    setTimeout(() => { refreshInbox(); refreshUsage(); }, 300);
  }
}

startBtn.onclick = async () => {
  startBtn.disabled = true; // 더블클릭 방지
  try {
    await api('/api/meeting', { method: 'POST' });
    state.meeting = true; state.bubbles = {};
    setStatus('회의를 시작합니다…');
    es = new EventSource('/api/meeting/stream');
    es.onmessage = (m) => onEvent(JSON.parse(m.data));
  } catch (e) { setStatus((e as Error).message, true); startBtn.disabled = false; }
};

(async () => {
  try {
    emps = await api<Emp[]>('/api/employees');
    const seats = layoutSeats(emps.length, state.w, state.h);
    state.actors = emps.map<Actor>((e, i) => ({ id: e.id, name: e.name, role: e.role, color: colorFor(i), x: seats[i].x, y: seats[i].y }));
  } catch (e) { setStatus(`직원 정보를 불러오지 못했습니다: ${(e as Error).message}`, true); startBtn.disabled = true; }
  frame(); refreshInbox(); refreshUsage();
})();
