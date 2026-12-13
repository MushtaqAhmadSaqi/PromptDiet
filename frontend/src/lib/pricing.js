export const MODEL_PRICING = {
  'gpt-4o': { name: 'GPT-4o', costPerMillion: 2.50, provider: 'OpenAI' },
  'gpt-4o-mini': { name: 'GPT-4o mini', costPerMillion: 0.15, provider: 'OpenAI' },
  'claude-sonnet-4': { name: 'Claude Sonnet 4', costPerMillion: 3.00, provider: 'Anthropic' },
  'claude-3-5-sonnet': { name: 'Claude 3.5 Sonnet', costPerMillion: 3.00, provider: 'Anthropic' },
  'gemini-2.5-pro': { name: 'Gemini 2.5 Pro', costPerMillion: 1.25, provider: 'Google' },
  'gemini-2.5-flash': { name: 'Gemini 2.5 Flash', costPerMillion: 0.15, provider: 'Google' },
  'gemini-2.5-flash-lite': { name: 'Gemini 2.5 Flash-Lite', costPerMillion: 0.10, provider: 'Google' },
  'deepseek-v3': { name: 'DeepSeek-V3', costPerMillion: 0.27, provider: 'DeepSeek' },
};

export function resolveModelRate(modelKey = 'gpt-4o', customRate = null) {
  if (modelKey === 'custom' && customRate !== null && customRate !== '' && Number.isFinite(Number(customRate))) {
    return {
      name: 'Custom Rate',
      costPerMillion: Math.max(0, Number(customRate)),
      provider: 'User Defined',
    };
  }
  return MODEL_PRICING[modelKey] || MODEL_PRICING['gpt-4o'];
}

export function calculateSignedCostDelta(tokensSaved, modelKey = 'gpt-4o', customRate = null) {
  if (!tokensSaved) return 0;
  const { costPerMillion } = resolveModelRate(modelKey, customRate);
  return Number(((tokensSaved / 1_000_000) * costPerMillion).toFixed(6));
}
