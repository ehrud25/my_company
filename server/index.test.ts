import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from './index';
import { loadConfig } from './config';

describe('scaffold', () => {
  it('GET /api/health returns ok', async () => {
    const res = await request(createApp()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
  it('loadConfig works without keys', () => {
    const c = loadConfig({});
    expect(c.anthropicKey).toBeUndefined();
    expect(c.geminiKey).toBeUndefined();
    expect(c.maxCalls).toBe(40);
  });
});
