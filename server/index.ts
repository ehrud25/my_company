import express from 'express';
import type { Response } from 'express';
import { MeetingLock, type MeetingEvent, type Proposal } from './meeting';
import type { Employee } from './employees';
import { getProposal, listProposals, saveProposal } from './report';

export type AppOpts = {
  inboxDir: string;
  employees: Employee[];
  usage: () => number;
  /** 회의를 실행한다. 진행 이벤트는 emit 으로 내보내고 완성된 기획안을 반환한다. */
  meeting: (emit: (e: MeetingEvent) => void) => Promise<Proposal>;
};

export function createApp(opts?: AppOpts) {
  const app = express();
  app.use(express.json());
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  if (!opts) return app;

  const lock = new MeetingLock();
  const clients = new Set<Response>();
  let buffer: MeetingEvent[] = []; // 늦게 접속한 화면에 현재 회의를 다시 보여주기 위함
  const emit = (e: MeetingEvent) => {
    buffer.push(e);
    for (const c of clients) c.write(`data: ${JSON.stringify(e)}\n\n`);
  };

  app.post('/api/meeting', (_req, res) => {
    if (!lock.tryStart()) return res.status(409).json({ error: '이미 회의가 진행 중입니다.' });
    buffer = [];
    res.status(202).json({ started: true });
    opts.meeting(emit)
      .then((p) => saveProposal(p, opts.inboxDir))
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
  app.get('/api/usage', (_req, res) => res.json({ calls: opts.usage() }));
  return app;
}
