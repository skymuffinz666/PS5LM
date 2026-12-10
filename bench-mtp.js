// MTP/ngram bench harness: warmup + measured run per prompt, prints decode tok/s.
// Usage: node bench-mtp.js <label> [prose|code|both]
const label = process.argv[2] || 'run';
const which = process.argv[3] || 'both';
const BASE = 'http://192.168.1.44:8081/v1/chat/completions';

const PROMPTS = {
  prose: 'Explain in detail how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough and technical.',
  // agent-style: the reply echoes the prompt's code block, which ngram drafting feeds on
  code: 'Repeat the following TypeScript code block exactly three times verbatim, then stop:\n\n```typescript\nfunction parseInput(input: string): number {\n  if (input == null) {\n    throw new TypeError("input must not be null");\n  }\n  const trimmed = input.trim();\n  if (trimmed.length === 0) {\n    return 0;\n  }\n  const value = Number(trimmed);\n  if (Number.isNaN(value)) {\n    throw new RangeError("input is not a number: " + trimmed);\n  }\n  if (value < -1000000 || value > 1000000) {\n    throw new RangeError("input out of bounds: " + trimmed);\n  }\n  return value;\n}\n\nfunction stringifyInput(value: number): string {\n  if (!Number.isFinite(value)) {\n    return "null";\n  }\n  return value.toFixed(2);\n}\n```\n'
};

async function call(prompt, maxTokens) {
  const t0 = Date.now();
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: prompt }], max_tokens: maxTokens, temperature: 0, stream: false })
  });
  const j = await res.json();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + JSON.stringify(j).slice(0, 300));
  return { j, wall: Date.now() - t0 };
}

(async () => {
  const results = [];
  const names = which === 'both' ? ['prose', 'code'] : [which];
  for (const name of names) {
    const prompt = PROMPTS[name];
    console.log(`[${label}/${name}] warmup (64 tok)...`);
    await call(prompt, 64);
    console.log(`[${label}/${name}] measured run A (256 tok, discarded - cache warming)...`);
    await call(prompt, 256);
    console.log(`[${label}/${name}] measured run B (256 tok, reported)...`);
    const { j, wall } = await call(prompt, 256);
    const t = j.timings || {};
    results.push({
      label, prompt: name,
      prompt_n: t.prompt_n,
      prompt_per_second: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null,
      predicted_n: t.predicted_n,
      decode_per_second: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null,
      wall_ms: wall,
      finish_reason: j.choices && j.choices[0] ? j.choices[0].finish_reason : null
    });
  }
  console.log(JSON.stringify(results, null, 1));
  require('fs').writeFileSync(`D:/AIProjects/PS5LM/bench/bench-${label}.json`, JSON.stringify(results, null, 1));
})().catch(e => { console.error('BENCH FAILED:', e.message); process.exit(1); });
