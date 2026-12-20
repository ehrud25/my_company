import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import type { LlmClient } from './types';

/** API 키 없이 로그인된 `claude` CLI(내 구독 계정)로 호출한다. shortcut: 호출마다 프로세스를 새로 띄워 느리다, 속도가 문제면 API 키 사용. */
export function claudeCliClient(timeoutMs = 120_000): LlmClient {
  return {
    complete(system, user, maxChars) {
      const prompt = `[역할]\n${system}\n\n[요청]\n${user}\n\n답변은 ${maxChars}자 이내로, 도구 없이 텍스트로만 하세요.`;
      return new Promise((resolve, reject) => {
        // cwd 를 임시폴더로 해 이 프로젝트의 CLAUDE.md 가 직원 발언에 섞이지 않게 한다
        const p = spawn('claude', ['-p', '--tools', '', '--disable-slash-commands', '--no-session-persistence'], {
          cwd: tmpdir(), shell: true, stdio: ['pipe', 'pipe', 'pipe'],
        });
        let out = '', err = '';
        const timer = setTimeout(() => { p.kill(); reject(new Error('claude CLI 시간 초과')); }, timeoutMs);
        p.stdout.on('data', (d) => (out += d));
        p.stderr.on('data', (d) => (err += d));
        p.on('error', (e) => { clearTimeout(timer); reject(e); });
        p.on('close', (code) => {
          clearTimeout(timer);
          code === 0 && out.trim() ? resolve(out) : reject(new Error(`claude CLI 실패(${code}): ${err.slice(0, 200)}`));
        });
        p.stdin.end(prompt);
      });
    },
  };
}
