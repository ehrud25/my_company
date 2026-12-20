import { describe, it, expect } from 'vitest';
import { loadEmployees, systemPrompt } from './employees';

describe('employees', () => {
  const emps = loadEmployees();
  it('has 8 unique roles, all 30 years', () => {
    expect(emps).toHaveLength(8);
    expect(new Set(emps.map((e) => e.role)).size).toBe(8);
    expect(new Set(emps.map((e) => e.id)).size).toBe(8);
    expect(emps.every((e) => e.years === 30)).toBe(true);
  });
  it('splits models 4/4', () => {
    expect(emps.filter((e) => e.model === 'claude')).toHaveLength(4);
    expect(emps.filter((e) => e.model === 'gemini')).toHaveLength(4);
  });
  it('exactly one facilitator (기획)', () => {
    expect(emps.filter((e) => e.role === '기획')).toHaveLength(1);
  });
  it('systemPrompt embeds persona', () => {
    const e = emps[0];
    const p = systemPrompt(e);
    expect(p).toContain(e.name);
    expect(p).toContain(e.role);
    expect(p).toContain(e.career[0]);
    expect(p).toContain(e.style);
  });
});
