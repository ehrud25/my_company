import { describe, it, expect } from 'vitest';
import { createRouter } from './router';
import { BudgetExceededError, NoModelError, type LlmClient } from './types';

const ok = (t: string): LlmClient => ({ complete: async () => t });
const fail: LlmClient = { complete: async () => { throw new Error('boom'); } };
const cfg = { maxCalls: 40 };

describe('router', () => {
  it('falls back when preferred fails', async () => {
    const r = createRouter(cfg, { claude: fail, gemini: ok('G') });
    expect(await r.ask('claude', 's', 'u')).toBe('G');
  });
  it('uses the other when preferred has no key', async () => {
    const r = createRouter(cfg, { gemini: ok('G') });
    expect(await r.ask('claude', 's', 'u')).toBe('G');
  });
  it('throws NoModelError when no clients', async () => {
    const r = createRouter(cfg, {});
    await expect(r.ask('claude', 's', 'u')).rejects.toBeInstanceOf(NoModelError);
  });
  it('enforces call budget', async () => {
    const r = createRouter(cfg, { claude: ok('C') });
    for (let i = 0; i < 40; i++) await r.ask('claude', 's', 'u');
    await expect(r.ask('claude', 's', 'u')).rejects.toBeInstanceOf(BudgetExceededError);
    expect(r.calls()).toBe(40);
  });
  it('treats empty reply as failure and falls back', async () => {
    const r = createRouter(cfg, { claude: ok('  '), gemini: ok('G') });
    expect(await r.ask('claude', 's', 'u')).toBe('G');
  });
  it('rejects when both fail', async () => {
    const r = createRouter(cfg, { claude: fail, gemini: ok('') });
    await expect(r.ask('claude', 's', 'u')).rejects.toThrow();
  });
});
