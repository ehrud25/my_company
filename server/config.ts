export type Config = { anthropicKey?: string; geminiKey?: string; maxCalls: number };

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return {
    anthropicKey: env.ANTHROPIC_API_KEY || undefined,
    geminiKey: env.GEMINI_API_KEY || undefined,
    maxCalls: 40,
  };
}
