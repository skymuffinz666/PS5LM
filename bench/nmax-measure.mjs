// node bench/nmax-measure.mjs <label> <n-max>
// Warm the loose title, run two sustained greedy decode requests (512 tokens
// each), then parse the app log's draft-acceptance lines for the current boot.
// Acceptance/mean-len are transport-independent (thin == PF24 proved it), so
// the loose lane measures the MTP n-max tradeoff without pkg rebuilds.
import fs from 'node:fs';
const [label, nMax] = process.argv.slice(2);
const host = process.env.PS5_HOST || '192.168.1.44';
const api = `http://${host}:8081/`, enc = encodeURIComponent;
const chat = async (user, maxTokens) => {
  const res = await fetch(api + 'v1/chat/completions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: user }],
      max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
    signal: AbortSignal.timeout(600000),
  });
  const j = await res.json();
  if (!res.ok) throw Error('HTTP ' + res.status + ' ' + JSON.stringify(j).slice(0, 200));
  return j;
};
(async () => {
  await chat('Warm up the server. Reply with "Ready." in one sentence.', 64);
  const prompt = 'Write a detailed technical essay of at least 600 words about how NVMe ' +
    'solid-state drives work: NAND flash, pages and blocks, the controller, wear leveling, ' +
    'over-provisioning, and the interface stack. Cover each part in detail.';
  const reqs = [];
  for (let i = 0; i < 2; i++) {
    const t = Date.now();
    const j = await chat(prompt, 512);
    const tm = j.timings || {};
    reqs.push({ wall_s: +((Date.now() - t) / 1000).toFixed(1), prompt_n: tm.prompt_n,
      cached_n: tm.cache_n ?? null, gen_n: j.usage?.completion_tokens ?? null,
      decode_tok_s: tm.predicted_per_second ? +tm.predicted_per_second.toFixed(1) : null,
      finish: j.choices?.[0]?.finish_reason ?? null });
    console.log('req', i, JSON.stringify(reqs.at(-1)));
  }
  const log = await (await fetch(`http://${host}:8888/fs?path=${enc('/data/PS5LM/apr-app.log')}`)).text();
  const section = log.slice(log.lastIndexOf('ps5lm-app: arg --log-file'));
  const drafts = [...section.matchAll(/draft acceptance = ([\d.]+) \(\s*(\d+) accepted \/(\s*)(\d+) generated\), mean len =\s*([\d.]+)/g)]
    .map(m => ({ acc: +m[1], accepted: +m[2], drafted: +m[4], mean_len: +m[5] }));
  const accepted = drafts.reduce((s, d) => s + d.accepted, 0);
  const drafted = drafts.reduce((s, d) => s + d.drafted, 0);
  const out = { label, n_max: +nMax, reqs, drafts, accepted, drafted,
    acceptance_pct: drafted ? +(100 * accepted / drafted).toFixed(2) : null,
    mean_len: drafts.length ? +(drafts.reduce((s, d) => s + d.mean_len, 0) / drafts.length).toFixed(3) : null,
    tokens_per_cycle: drafted ? +(1 + accepted / drafted).toFixed(3) : null };
  fs.writeFileSync(`bench/nmax-${label}.json`, JSON.stringify(out, null, 1) + '\n');
  console.log(JSON.stringify(out, null, 1));
})();
