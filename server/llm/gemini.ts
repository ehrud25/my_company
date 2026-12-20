import { GoogleGenAI } from '@google/genai';
import type { LlmClient } from './types';

export function geminiClient(apiKey: string, model = process.env.GEMINI_MODEL ?? 'gemini-3-flash-preview'): LlmClient {
  const ai = new GoogleGenAI({ apiKey });
  return {
    async complete(system, user, maxChars) {
      const res = await ai.models.generateContent({
        model,
        contents: user,
        config: { systemInstruction: system, maxOutputTokens: Math.max(1024, maxChars * 4) },
      });
      return res.text ?? '';
    },
  };
}
