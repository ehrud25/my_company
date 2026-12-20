import { BudgetExceededError, NoModelError, type LlmClient, type ModelName } from './types';
import { claudeClient } from './claude';
import { geminiClient } from './gemini';
import { claudeCliClient } from './claude-cli';
import type { Config } from '../config';

export type Clients = Partial<Record<ModelName, LlmClient>>;

export function clientsFromConfig(cfg: Config): Clients {
  return {
    // 키가 없으면 로그인된 claude CLI(내 계정)를 쓴다. CLAUDE_CLI=off 로 끌 수 있다.
    ...(cfg.anthropicKey ? { claude: claudeClient(cfg.anthropicKey) } : process.env.CLAUDE_CLI !== 'off' ? { claude: claudeCliClient() } : {}),
    ...(cfg.geminiKey && { gemini: geminiClient(cfg.geminiKey) }),
  };
}

export function createRouter(cfg: Pick<Config, 'maxCalls'>, clients: Clients, maxChars = 400) {
  let calls = 0;
  return {
    calls: () => calls,
    async ask(model: ModelName, system: string, user: string, maxCharsOverride = maxChars): Promise<string> {
      const other: ModelName = model === 'claude' ? 'gemini' : 'claude';
      const order = [model, other].filter((m) => clients[m]);
      if (order.length === 0) throw new NoModelError('사용 가능한 API 키가 없습니다. .env에 ANTHROPIC_API_KEY 또는 GEMINI_API_KEY를 입력하세요.');
      let lastErr: unknown = new Error('empty response');
      for (const m of order) {
        if (calls >= cfg.maxCalls) throw new BudgetExceededError(`호출 상한(${cfg.maxCalls}회) 초과`);
        calls++;
        try {
          const text = (await clients[m]!.complete(system, user, maxCharsOverride)).trim();
          if (text) return text.slice(0, maxCharsOverride);
          lastErr = new Error(`${m}: empty response`);
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr;
    },
  };
}
export type Router = ReturnType<typeof createRouter>;
