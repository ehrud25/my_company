import { basename } from 'node:path';
import express from 'express';
import type { Response } from 'express';
import { MeetingLock, type MeetingEvent, type Proposal } from './meeting';
import type { Employee } from './employees';
import { getProposal, listProposals, saveProposal } from './report';
import {
  buildDeterministicBriefing,
  type ChatTurn,
  type SecretaryBriefing,
  type SecretaryChatInput,
  type SecretaryChatResult,
} from './briefing';

export type StreamEvent =
  | MeetingEvent
  | { type: 'briefing'; proposalId: string; briefing: SecretaryBriefing };

export type AppOpts = {
  inboxDir: string;
  employees: Employee[];
  usage: () => number;
  /** 회의를 실행한다. 진행 이벤트는 emit 으로 내보내고 완성된 기획안을 반환한다. */
  meeting: (emit: (e: MeetingEvent) => void) => Promise<Proposal>;
  /** 보고함에 저장된 문서를 비서가 대표님께 최종 보고할 브리핑으로 정리한다. */
  briefing?: (p: Proposal, id: string) => Promise<SecretaryBriefing>;
  /** 대표님과 비서의 티키타카 대화 (Claude CLI 연동). */
  secretaryChat?: (input: SecretaryChatInput) => Promise<SecretaryChatResult>;
};

export function createApp(opts?: AppOpts) {
  const app = express();
  app.use(express.json());
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  if (!opts) return app;

  const lock = new MeetingLock();
  const clients = new Set<Response>();
  const briefingCache = new Map<string, SecretaryBriefing>();
  let buffer: StreamEvent[] = []; // 늦게 접속한 화면에 현재 회의를 다시 보여주기 위함
  const emit = (e: StreamEvent) => {
    buffer.push(e);
    for (const c of clients) c.write(`data: ${JSON.stringify(e)}\n\n`);
  };

  const getOrCreateBriefing = async (p: Proposal, id: string): Promise<SecretaryBriefing> => {
    const cached = briefingCache.get(id);
    if (cached) return cached;
    const b = opts.briefing
      ? await opts.briefing(p, id).catch(() => buildDeterministicBriefing(p, id))
      : buildDeterministicBriefing(p, id);
    briefingCache.set(id, b);
    return b;
  };

  app.post('/api/meeting', (_req, res) => {
    if (!lock.tryStart()) return res.status(409).json({ error: '이미 회의가 진행 중입니다.' });
    buffer = [];
    res.status(202).json({ started: true });
    opts.meeting(emit)
      .then(async (p) => {
        const savedPath = saveProposal(p, opts.inboxDir);
        const id = basename(savedPath, '.json');
        const briefing = await getOrCreateBriefing(p, id);
        emit({ type: 'briefing', proposalId: id, briefing });
      })
      .catch((err) => {
        if (!buffer.some((e) => e.type === 'error')) emit({ type: 'error', text: String(err?.message ?? err) });
      })
      .finally(() => lock.end());
  });

  app.get('/api/meeting/stream', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    for (const e of buffer) res.write(`data: ${JSON.stringify(e)}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });

  app.get('/api/employees', (_req, res) => res.json(opts.employees));
  app.get('/api/inbox', (_req, res) => res.json(listProposals(opts.inboxDir)));
  app.get('/api/inbox/:id', (req, res) => {
    const p = getProposal(req.params.id, opts.inboxDir);
    return p ? res.json(p) : res.status(404).json({ error: 'not found' });
  });
  app.post('/api/inbox/:id/briefing', async (req, res) => {
    const p = getProposal(req.params.id, opts.inboxDir);
    if (!p) return res.status(404).json({ error: 'not found' });
    const briefing = await getOrCreateBriefing(p, req.params.id);
    return res.json(briefing);
  });
  app.post('/api/secretary/chat', async (req, res) => {
    const body = (req.body ?? {}) as { message?: unknown; history?: unknown; proposalId?: unknown };
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) return res.status(400).json({ error: '질문 내용을 입력해 주세요.' });
    if (message.length > 2000) return res.status(400).json({ error: '질문은 2,000자 이내로 입력해 주세요.' });
    if (!opts.secretaryChat) {
      return res.status(503).json({ error: '비서 대화 기능이 연결되지 않았습니다.' });
    }

    const history: ChatTurn[] = Array.isArray(body.history)
      ? body.history
          .filter(
            (t): t is ChatTurn =>
              Boolean(t) &&
              (t.role === 'ceo' || t.role === 'secretary') &&
              typeof t.text === 'string' &&
              t.text.trim().length > 0
          )
          .slice(-10)
      : [];

    const summaries = listProposals(opts.inboxDir);
    const targetId =
      typeof body.proposalId === 'string' && body.proposalId
        ? body.proposalId
        : summaries[0]?.id;
    const proposal = targetId ? getProposal(targetId, opts.inboxDir) : null;

    try {
      const result = await opts.secretaryChat({
        message,
        history,
        proposal,
        inboxTitles: summaries.map((s) => s.title),
      });
      return res.json(result);
    } catch (err) {
      return res.status(502).json({ error: `Claude CLI 응답 오류: ${(err as Error)?.message ?? String(err)}` });
    }
  });
  app.get('/api/usage', (_req, res) => res.json({ calls: opts.usage() }));
  return app;
}
