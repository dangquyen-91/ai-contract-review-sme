/**
 * Google's paid standard price in USD per million tokens (https://ai.google.dev/gemini-api/docs/pricing,
 * read on 2026-12-26). Thinking tokens are billed as output. Add a row when GEMINI_MODEL changes:
 * a model missing here is counted without a cost, and the Administrator is told so.
 */
export const AI_PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  'gemini-3.1-flash-lite': { input: 0.25, cachedInput: 0.025, output: 1.5 },
  'gemini-embedding-001': { input: 0.15, cachedInput: 0.15, output: 0 },
};
