import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import request from 'supertest';
import { buildDeterministicBriefing, chatWithSecretary, createSecretaryBriefing } from './briefing';
import { createApp } from './index';
import { saveProposal } from './report';
import { loadEmployees } from './employees';
import type { Proposal } from './meeting';

const sampleProposal: Proposal = {
  title: 'AI 세무 자동화 SaaS',
  markdown: '# AI 세무 자동화 SaaS\n\n## 한 줄 요약\n소상공인 영수증을 자동 분류하고 부가세 신고를 대행하는 서비스입니다 [1].\n\n## 수익모델\n- 월 29,000원 구독 모델\n- 세무사 제휴 수수료 10%',
  sources: [{ title: '소상공인 세무 리포트', url: 'https://example.com/1', summary: '요약' }],
  createdAt: '2026-12-20T09:00:00.000Z',
};

describe('secretary briefing', () => {
  it('builds a clean deterministic briefing without LLM', () => {
    const b = buildDeterministicBriefing(sampleProposal, '123');
    expect(b.proposalId).toBe('123');
    expect(b.title).toBe('AI 세무 자동화 SaaS');
    expect(b.secretaryName).toBe('김서연');
    expect(b.summary).toContain('소상공인');
    expect(b.highlights.length).toBeGreaterThan(0);
    expect(b.recommendation.length).toBeGreaterThan(0);
  });

  it('uses LLM JSON output when available and falls back safely on error', async () => {
    const ok = await createSecretaryBriefing(sampleProposal, {
      proposalId: '123',
      router: {
        ask: async () =>
          JSON.stringify({
            summary: '소상공인 대상 AI 세무 SaaS 기획안입니다.',
            highlights: ['월 29,000원 구독', 'MVP 4주 개발'],
            recommendation: 'MVP 착수를 승인해 주시면 바로 개발팀에 전달하겠습니다.',
          }),
      },
    });
    expect(ok.summary).toBe('소상공인 대상 AI 세무 SaaS 기획안입니다.');
    expect(ok.highlights).toEqual(['월 29,000원 구독', 'MVP 4주 개발']);

    const fallback = await createSecretaryBriefing(sampleProposal, {
      proposalId: '123',
      router: { ask: async () => { throw new Error('no api key'); } },
    });
    expect(fallback.title).toBe('AI 세무 자동화 SaaS');
    expect(fallback.highlights.length).toBeGreaterThan(0);
  });

  it('POST /api/inbox/:id/briefing returns 200 for existing proposal and 404 otherwise', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'briefing-'));
    try {
      const savedPath = saveProposal(sampleProposal, dir);
      const id = basename(savedPath, '.json');
      const app = createApp({
        inboxDir: dir,
        employees: loadEmployees(),
        usage: () => 0,
        meeting: async () => sampleProposal,
      });

      const res = await request(app).post(`/api/inbox/${id}/briefing`);
      expect(res.status).toBe(200);
      expect(res.body.title).toBe('AI 세무 자동화 SaaS');
      expect(res.body.secretaryName).toBe('김서연');

      const notFound = await request(app).post('/api/inbox/999999999/briefing');
      expect(notFound.status).toBe(404);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('POST /api/secretary/chat validates input and passes inbox context & history to Claude CLI', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sec-chat-'));
    try {
      const savedPath = saveProposal(sampleProposal, dir);
      const id = basename(savedPath, '.json');
      let capturedPrompt = '';
      const app = createApp({
        inboxDir: dir,
        employees: loadEmployees(),
        usage: () => 0,
        meeting: async () => sampleProposal,
        secretaryChat: (input) =>
          chatWithSecretary(
            input,
            {
              complete: async (_sys, user) => {
                capturedPrompt = user;
                return '대표님, 월 29,000원 구독 모델로 검증하시면 됩니다.';
              },
            },
            'claude-cli'
          ),
      });

      const emptyRes = await request(app).post('/api/secretary/chat').send({ message: '   ' });
      expect(emptyRes.status).toBe(400);

      const okRes = await request(app)
        .post('/api/secretary/chat')
        .send({
          message: '수익모델만 다시 알려줘',
          proposalId: id,
          history: [
            { role: 'ceo', text: '핵심 요약해줘' },
            { role: 'secretary', text: '소상공인 세무 자동화 SaaS입니다.' },
          ],
        });
      expect(okRes.status).toBe(200);
      expect(okRes.body).toEqual({
        reply: '대표님, 월 29,000원 구독 모델로 검증하시면 됩니다.',
        source: 'claude-cli',
      });
      expect(capturedPrompt).toContain('AI 세무 자동화 SaaS');
      expect(capturedPrompt).toContain('핵심 요약해줘');
      expect(capturedPrompt).toContain('수익모델만 다시 알려줘');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
