import { describe, it, expect } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from './index';
import { runMeeting } from './meeting';
import { loadEmployees } from './employees';
import { createRouter } from './llm/router';

describe('e2e meeting flow (fake LLM)', () => {
  it('POST /api/meeting → proposal with sources lands in inbox', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'e2e-'));
    const employees = loadEmployees();
    const fake = { complete: async (_s: string, u: string) => (u.includes('기획안') ? '# 테스트 아이템\n근거 [1]' : '발언입니다') };
    const router = createRouter({ maxCalls: 40 }, { claude: fake, gemini: fake });
    const collect = async () => [{ title: 'S', url: 'http://s', summary: '' }];
    const app = createApp({
      inboxDir: dir, employees, usage: () => router.calls(),
      meeting: (emit) => runMeeting({ employees, router, collect }, emit),
    });
    expect((await request(app).post('/api/meeting')).status).toBe(202);
    let list: { id: string }[] = [];
    for (let i = 0; i < 50 && list.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 20));
      list = (await request(app).get('/api/inbox')).body;
    }
    expect(list).toHaveLength(1);
    const p = (await request(app).get(`/api/inbox/${list[0].id}`)).body;
    expect(p.title).toBe('테스트 아이템');
    expect(p.sources[0].url).toBe('http://s');
    expect((await request(app).get('/api/usage')).body.calls).toBe(17);
    rmSync(dir, { recursive: true, force: true });
  });
});
