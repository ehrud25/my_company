import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { saveProposal, listProposals } from './report';
import { createApp } from './index';
import type { Proposal } from './meeting';

const mk = (sources = [{ title: 'A', url: 'http://a', summary: '' }]): Proposal =>
  ({ title: 'T', markdown: '# T', sources, createdAt: new Date().toISOString() });
let dir = '';
const fresh = () => (dir = mkdtempSync(join(tmpdir(), 'inbox-')));
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe('report storage', () => {
  it('rejects a proposal without sources', () => {
    expect(() => saveProposal(mk([]), fresh())).toThrow(/출처/);
  });
  it('saves and lists', () => {
    const d = fresh();
    saveProposal(mk(), d);
    expect(listProposals(d)).toHaveLength(1);
    expect(listProposals(d)[0].title).toBe('T');
  });
});

describe('api', () => {
  it('returns 409 when a meeting is already running, and stores the result', async () => {
    const d = fresh();
    let finish!: (p: Proposal) => void;
    const app = createApp({
      inboxDir: d,
      employees: [],
      usage: () => 0,
      meeting: () => new Promise<Proposal>((r) => { finish = r; }),
    });
    expect((await request(app).post('/api/meeting')).status).toBe(202);
    expect((await request(app).post('/api/meeting')).status).toBe(409);
    finish(mk());
    await new Promise((r) => setTimeout(r, 20));
    const inbox = await request(app).get('/api/inbox');
    expect(inbox.body).toHaveLength(1);
    const one = await request(app).get(`/api/inbox/${inbox.body[0].id}`);
    expect(one.body.markdown).toBe('# T');
    expect((await request(app).get('/api/inbox/nope')).status).toBe(404);
    expect((await request(app).post('/api/meeting')).status).toBe(202);
  });
});
