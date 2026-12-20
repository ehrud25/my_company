import { describe, it, expect } from 'vitest';
import { runMeeting, MeetingLock, type MeetingEvent } from './meeting';
import { loadEmployees } from './employees';
import { BudgetExceededError } from './llm/types';

const sources = [
  { title: 'A', url: 'http://a', summary: 's' },
  { title: 'B', url: 'http://b', summary: 's' },
];
const employees = loadEmployees();
const collect = async () => sources;

function run(ask: (m: string, s: string, u: string, n?: number) => Promise<string>, col = collect) {
  const events: MeetingEvent[] = [];
  const p = runMeeting({ employees, router: { ask: ask as never }, collect: col }, (e) => events.push(e));
  return { events, p };
}

describe('runMeeting', () => {
  it('emits ordered phases and a cited proposal', async () => {
    const { events, p } = run(async (_m, _s, u) => (u.includes('기획안') ? '# 제목\n내용 [1]' : '발언'));
    const proposal = await p;
    const phases = events.filter((e) => e.type === 'phase').map((e) => e.phase);
    expect(phases).toEqual(['수집', '라운드1', '라운드2', '종합']);
    expect(events.filter((e) => e.type === 'speak')).toHaveLength(16);
    expect(events.at(-1)!.type).toBe('done');
    expect(proposal.sources.map((s) => s.url)).toEqual(['http://a']);
  });
  it('skips a speaker whose call fails', async () => {
    let n = 0;
    const { events, p } = run(async (_m, _s, u) => {
      if (u.includes('기획안')) return '내용 [2]';
      if (n++ === 0) throw new Error('boom');
      return '발언';
    });
    await p;
    expect(events.filter((e) => e.type === 'speak')).toHaveLength(15);
  });
  it('on budget exhaustion still delivers a proposal from the transcript', async () => {
    let n = 0;
    const { events, p } = run(async () => {
      if (n++ >= 3) throw new BudgetExceededError('limit');
      return '발언';
    });
    const proposal = await p;
    expect(proposal.sources.length).toBeGreaterThan(0);
    expect(events.at(-1)!.type).toBe('done');
  });
  it('aborts with an error when every speaker fails (e.g. no API keys)', async () => {
    const { events, p } = run(async () => { throw new Error('API 키가 없습니다'); });
    await expect(p).rejects.toThrow(/API 키/);
    expect(events.at(-1)!.type).toBe('error');
    expect(events.some((e) => e.type === 'done')).toBe(false);
  });
  it('fails clearly when no sources were collected', async () => {
    const { events, p } = run(async () => 'x', async () => []);
    await expect(p).rejects.toThrow(/자료/);
    expect(events.at(-1)!.type).toBe('error');
  });
});

describe('MeetingLock', () => {
  it('allows only one meeting at a time', () => {
    const l = new MeetingLock();
    expect(l.tryStart()).toBe(true);
    expect(l.tryStart()).toBe(false);
    l.end();
    expect(l.tryStart()).toBe(true);
  });
});
