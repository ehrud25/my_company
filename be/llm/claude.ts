import Anthropic from '@anthropic-ai/sdk';
import type { LlmClient } from './types';

export function claudeClient(apiKey: string, model = 'claude-sonnet-5-5'): LlmClient {
  const client = new Anthropic({ apiKey });
  return {
    async complete(system, user, maxChars) {
      const msg = await client.messages.create({
        model,
        max_tokens: Math.max(256, maxChars * 2), // 한글은 글자당 토큰이 많아 여유를 둔다
        system,
        messages: [{ role: 'user', content: user }],
      });
      const block = msg.content[0];
      return block?.type === 'text' ? block.text : '';
    },
  };
}
