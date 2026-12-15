// Provider-neutral model interface: complete({ system, prompt }) -> { text, usd }.
// Adapters are small. Switching provider = set MODEL_PROVIDER. Spend is capped per month by the caller (see capCheck).
const PRICES = { // USD per million tokens [input, output]. Estimates for the cap only; confirm against the provider's price page.
  'claude-haiku-5-5': [1, 5], 'claude-sonnet-5-5': [3, 15],
};
export const estimateUsd = (model, tin, tout) => { const [i, o] = PRICES[model] || [5, 25]; return (tin * i + tout * o) / 1e6; };

const adapters = {
  async anthropic({ system, prompt, model }, env, f) {
    const r = await f('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 2000, system, messages: [{ role: 'user', content: prompt }] }),
    });
    if (!r.ok) throw new Error(`model ${r.status}`);
    const j = await r.json();
    return { text: j.content.map(c => c.text || '').join(''), usd: estimateUsd(model, j.usage.input_tokens, j.usage.output_tokens) };
  },
};

// Refuses to call the model once this month's recorded AI spend reaches the cap.
export async function capCheck(db, capUsd, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const rows = await db.select('expenses', `category=eq.ai_models&occurred_on=gte.${start}&select=amount_cents`);
  const spent = rows.reduce((s, r) => s + r.amount_cents, 0) / 100;
  return { spent, ok: spent < capUsd };
}

export async function complete(args, { env = process.env, f = fetch, db } = {}) {
  const provider = env.MODEL_PROVIDER || 'anthropic';
  const model = env.MODEL_NAME || 'claude-haiku-5-5';
  const cap = Number(env.MODEL_MONTHLY_CAP_USD || 50);
  if (!adapters[provider]) throw new Error(`unknown model provider ${provider}`);
  const c = await capCheck(db, cap);
  if (!c.ok) throw new Error(`monthly AI cap reached ($${c.spent.toFixed(2)} of $${cap})`);
  const out = await adapters[provider]({ ...args, model }, env, f);
  await db.insert('expenses', { occurred_on: new Date().toISOString().slice(0, 10), category: 'ai_models', description: `${provider}/${model} call`, amount_cents: Math.max(1, Math.ceil(out.usd * 100)) });
  return out;
}
