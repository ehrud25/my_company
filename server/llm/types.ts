export interface LlmClient {
  complete(system: string, user: string, maxChars: number): Promise<string>;
}
export type ModelName = 'claude' | 'gemini';
export class BudgetExceededError extends Error {}
export class NoModelError extends Error {}
