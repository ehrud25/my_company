import type { Proposal } from './meeting';
import type { Router } from './llm/router';
import type { LlmClient } from './llm/types';

export type ChatTurn = { role: 'ceo' | 'secretary'; text: string };

export type SecretaryChatInput = {
  message: string;
  history?: ChatTurn[];
  proposal?: Proposal | null;
  inboxTitles?: string[];
};

export type SecretaryChatResult = {
  reply: string;
  source: 'claude-cli' | 'llm';
};

export type SecretaryBriefing = {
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

const SECRETARY_NAME = '김서연';
const SECRETARY_ROLE = '대표 비서';

const SECRETARY_SYSTEM_PROMPT = `당신은 1인 기업 대표님을 보좌하는 유능한 전담 비서 ${SECRETARY_NAME}입니다.
직원들이 회의해 보고함에 올린 기획안을 대표님이 30초 만에 의사결정할 수 있도록 핵심만 정중하고 간결하게 정리해 보고합니다.
반드시 아래 JSON 형식으로만 응답하세요 (코드블록 없이 순수 JSON):
{"summary":"대표님께 드리는 2~3문장 핵심 요약","highlights":["핵심 포인트 1","핵심 포인트 2","핵심 포인트 3"],"recommendation":"대표님이 바로 결정하실 다음 액션 1문장"}`;

function extractSections(md: string): Map<string, string[]> {
  const sections = new Map<string, string[]>();
  let current = '개요';
  for (const raw of (md ?? '').split(/\r?\n/)) {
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
  return sections;
}

function findSection(sections: Map<string, string[]>, keyword: string): string[] {
  for (const [k, v] of sections.entries()) {
    if (k.includes(keyword) && v.length > 0) return v;
  }
  return [];
}

/** 마크다운 본문에서 LLM 없이도 안전하게 핵심 요약/포인트를 추출하는 결정론적 폴백. */
export function buildDeterministicBriefing(proposal: Proposal, proposalId?: string): SecretaryBriefing {
  const sections = extractSections(proposal.markdown ?? '');
  const summaryLines = findSection(sections, '요약');
  const firstFallback = [...sections.values()].flat();

  const summary =
    (summaryLines.length ? summaryLines.join(' ') : firstFallback.slice(0, 2).join(' ')).slice(0, 240) ||
    `「${proposal.title}」 기획안이 보고함에 접수되었습니다.`;

  const highlights: string[] = [];
  const pick = (label: string, keyword: string) => {
    const arr = findSection(sections, keyword);
    if (arr[0]) highlights.push(`[${label}] ${arr[0].slice(0, 110)}`);
  };
  pick('문제·고객', '문제');
  pick('수익모델', '수익');
  pick('MVP 범위', '개발');
  pick('핵심 리스크', '리스크');

  if (highlights.length === 0) {
    for (const line of firstFallback) {
      if (highlights.length >= 3) break;
      const clean = line.slice(0, 100);
      if (clean.length >= 8 && !highlights.includes(clean)) highlights.push(clean);
    }
  }
  if (highlights.length === 0) {
    highlights.push(`참고 출처 ${proposal.sources?.length ?? 0}건이 포함된 기획안입니다.`);
  }

  const nextSteps = findSection(sections, '다음 단계');
  const recommendation =
    nextSteps[0]?.slice(0, 140) ||
    '전체 기획안 원문과 출처를 검토하신 뒤 착수 여부를 결정해 주시면 팀에 전달하겠습니다.';

  return {
    proposalId,
    title: proposal.title || '무제 기획안',
    secretaryName: SECRETARY_NAME,
    secretaryRole: SECRETARY_ROLE,
    greeting: `대표님, 보관함에 접수된 「${proposal.title || '신규 기획안'}」 핵심 내용을 정리해 보고드립니다.`,
    summary,
    highlights: highlights.slice(0, 4),
    recommendation,
    createdAt: proposal.createdAt ?? new Date().toISOString(),
  };
}

/** 보고함 문서를 비서가 대표님께 최종 보고할 브리핑으로 정리한다. LLM 실패 시 결정론적 요약으로 폴백. */
export async function createSecretaryBriefing(
  proposal: Proposal,
  opts?: { proposalId?: string; router?: Pick<Router, 'ask'> }
): Promise<SecretaryBriefing> {
  const fallback = buildDeterministicBriefing(proposal, opts?.proposalId);
  if (!opts?.router) return fallback;

  try {
    const raw = await opts.router.ask(
      'claude',
      SECRETARY_SYSTEM_PROMPT,
      `기획안 제목: ${proposal.title}\n\n기획안 본문:\n${proposal.markdown}\n\n위 문서를 대표님께 최종 보고할 JSON으로 정리하세요.`,
      600
    );
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]) as Partial<SecretaryBriefing>;
    return {
      ...fallback,
      summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : fallback.summary,
      highlights:
        Array.isArray(parsed.highlights) && parsed.highlights.length > 0
          ? parsed.highlights.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 4)
          : fallback.highlights,
      recommendation:
        typeof parsed.recommendation === 'string' && parsed.recommendation.trim()
          ? parsed.recommendation.trim()
          : fallback.recommendation,
    };
  } catch {
    return fallback;
  }
}

const SECRETARY_CHAT_SYSTEM = `당신은 1인 기업 대표님을 보좌하는 유능한 전담 비서 ${SECRETARY_NAME}입니다.
대표님과 자연스럽게 티키타카 대화를 나누듯, 핵심을 짚어 정중하고 명쾌하게 한국어로 답변하세요.
보관함(대표 보고함)에 있는 기획안 내용을 참고해 질문에 답하고, 필요하면 다음 실행 액션도 1~2문장으로 제안하세요.`;

/** 대표님과 비서의 티키타카 대화 — Claude CLI(또는 설정된 LLM 클라이언트)로 응답을 생성한다. */
export async function chatWithSecretary(
  input: SecretaryChatInput,
  client: Pick<LlmClient, 'complete'>,
  source: 'claude-cli' | 'llm' = 'claude-cli'
): Promise<SecretaryChatResult> {
  const recent = (input.history ?? []).slice(-10);
  const historyBlock = recent.length
    ? `[이전 대화]\n${recent.map((t) => `${t.role === 'ceo' ? '대표님' : `${SECRETARY_NAME} 비서`}: ${t.text}`).join('\n')}\n\n`
    : '';

  const inboxBlock = input.inboxTitles?.length
    ? `[보관함 문서 목록 (${input.inboxTitles.length}건)]\n${input.inboxTitles.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\n`
    : '';

  const docBlock = input.proposal
    ? `[현재 보고 중인 기획안: ${input.proposal.title}]\n${(input.proposal.markdown ?? '').slice(0, 3500)}\n\n`
    : '';

  const userPrompt = `${inboxBlock}${docBlock}${historyBlock}[대표님 질문]\n${input.message.trim()}`;
  const reply = (await client.complete(SECRETARY_CHAT_SYSTEM, userPrompt, 1200)).trim();
  if (!reply) throw new Error('비서 응답이 비어 있습니다.');
  return { reply, source };
}
