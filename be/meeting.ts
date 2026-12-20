import type { Employee } from './employees';
import { systemPrompt } from './employees';
import type { Source } from './news';
import type { Router } from './llm/router';
import { BudgetExceededError } from './llm/types';

export type MeetingEvent = {
  type: 'phase' | 'speak' | 'done' | 'error';
  phase?: '수집' | '라운드1' | '라운드2' | '종합';
  employeeId?: string;
  text?: string;
};
export type Proposal = { title: string; markdown: string; sources: Source[]; createdAt: string };
export type MeetingDeps = { employees: Employee[]; router: Pick<Router, 'ask'>; collect: () => Promise<Source[]> };

export class MeetingLock {
  private running = false;
  tryStart() { if (this.running) return false; this.running = true; return true; }
  end() { this.running = false; }
}

const PROPOSAL_SECTIONS = '한 줄 요약 / 문제와 고객 / 수익모델 / 개발 범위(MVP) / 비용·일정 / 리스크 / 경쟁 / 다음 단계';

export async function runMeeting(deps: MeetingDeps, emit: (e: MeetingEvent) => void): Promise<Proposal> {
  const { employees, router } = deps;
  emit({ type: 'phase', phase: '수집' });
  const sources = await deps.collect().catch(() => [] as Source[]);
  if (sources.length === 0) {
    const msg = '수집된 자료가 없어 회의를 열 수 없습니다. 인터넷 연결과 be/data/feeds.json을 확인하세요.';
    emit({ type: 'error', text: msg });
    throw new Error(msg);
  }
  const digest = sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.summary}`).join('\n');
  const transcript: string[] = [];
  let budgetHit = false;
  let lastErr: unknown;

  async function speakRound(prompt: (e: Employee) => string) {
    for (const e of employees) {
      if (budgetHit) return;
      try {
        const text = await router.ask(e.model, systemPrompt(e), prompt(e));
        transcript.push(`${e.name}(${e.role}): ${text}`);
        emit({ type: 'speak', employeeId: e.id, text });
      } catch (err) {
        lastErr = err;
        if (err instanceof BudgetExceededError) budgetHit = true; // 이미 나온 발언으로 마무리
      }
    }
  }

  emit({ type: 'phase', phase: '라운드1' });
  await speakRound(() =>
    `다음은 오늘 수집한 최신 자료입니다.\n${digest}\n\n당신의 전문 분야 관점에서, 대표가 직접 개발해 상용화할 수 있는 사업 아이템 아이디어 1개를 제안하세요. 근거로 삼은 자료 번호를 [번호]로 표시하세요.`);

  emit({ type: 'phase', phase: '라운드2' });
  await speakRound((e) =>
    `지금까지의 발언:\n${transcript.join('\n')}\n\n${e.role} 전문가로서 가장 유망한 아이디어 하나를 지지하거나 가장 위험한 아이디어 하나를 비판하세요. 구체적 이유를 한두 문장으로.`);

  if (transcript.length === 0) {
    const msg = `직원 발언을 하나도 얻지 못했습니다: ${(lastErr as Error)?.message ?? '알 수 없는 오류'}`;
    emit({ type: 'error', text: msg });
    throw new Error(msg);
  }

  emit({ type: 'phase', phase: '종합' });
  const facilitator = employees.find((e) => e.role === '기획') ?? employees[0];
  let markdown: string;
  try {
    markdown = await router.ask(
      facilitator.model, systemPrompt(facilitator),
      `회의 내용:\n${transcript.join('\n')}\n\n자료:\n${digest}\n\n사회자로서 가장 유망한 아이디어 1건을 골라 대표에게 올릴 기획안을 Markdown으로 작성하세요. 첫 줄은 "# 제목". 항목: ${PROPOSAL_SECTIONS}. 근거 자료는 본문에 [번호]로 반드시 인용하세요.`,
      2500);
  } catch {
    // 종합 호출이 실패해도 회의 기록으로 보고서를 남긴다
    markdown = `# 회의 요약 (종합 단계 실패)\n\n${transcript.join('\n\n')}\n\n근거 자료: [1] [2] [3]`;
  }
  const cited = [...new Set([...markdown.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))]
    .filter((n) => n >= 1 && n <= sources.length);
  const used = (cited.length ? cited : [1, 2, 3].filter((n) => n <= sources.length)).map((n) => sources[n - 1]);
  const title = (markdown.split('\n')[0] ?? '').replace(/^#+\s*/, '').trim() || '무제 기획안';
  const proposal: Proposal = { title, markdown, sources: used, createdAt: new Date().toISOString() };
  emit({ type: 'done', text: title });
  return proposal;
}
