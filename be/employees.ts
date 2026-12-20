import { readFileSync } from 'node:fs';

export type Employee = {
  id: string; name: string; role: string; model: 'claude' | 'gemini';
  years: 30; bio: string; career: string[]; style: string;
};

export function loadEmployees(path = 'be/data/employees.json'): Employee[] {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function systemPrompt(e: Employee): string {
  return [
    `당신은 가상 회사의 ${e.role} 담당 ${e.name}입니다. 이 분야 ${e.years}년차 베테랑입니다.`,
    `소개: ${e.bio}`,
    `경력:\n${e.career.map((c) => `- ${c}`).join('\n')}`,
    `말투/성향: ${e.style}`,
    `회사의 목표: 대표가 직접 개발해 상용화·수익화할 수 있는 사업 아이템을 찾는다.`,
    `규칙: 한국어로 말한다. 주어진 자료에 근거해 말하고, 자료에 없는 수치는 지어내지 않는다.`,
  ].join('\n');
}
