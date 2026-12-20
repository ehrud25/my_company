import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Proposal } from './meeting';

export type ProposalSummary = { id: string; title: string; createdAt: string };

export function saveProposal(p: Proposal, dir: string): string {
  if (p.sources.length === 0) throw new Error('출처가 없는 기획안은 저장할 수 없습니다.');
  mkdirSync(dir, { recursive: true });
  const id = String(Date.now());
  const file = join(dir, `${id}.json`);
  writeFileSync(file, JSON.stringify(p, null, 2), 'utf8');
  return file;
}

export function listProposals(dir: string): ProposalSummary[] {
  try {
    return readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse().map((f) => {
      const p: Proposal = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      return { id: f.replace('.json', ''), title: p.title, createdAt: p.createdAt };
    });
  } catch { return []; }
}

export function getProposal(id: string, dir: string): Proposal | null {
  if (!/^\d+$/.test(id)) return null; // 경로 조작 방지
  try { return JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')); } catch { return null; }
}
