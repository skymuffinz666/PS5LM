'use strict';
// Differential probe (NO restart - same boot as the cold run):
// send a FRONT-PERTURBED variant of the fixed prompt -> LCP with the retained slot ~1 token
// -> full re-prefill with expert cache / graphs / KV allocation / clocks all warm.
// Compare its first-ubatch progress rate vs the cold run's 74.2 tok/s (6.90 s for 512).
// If the first ubatch jumps toward ~400 tok/s: the cold tax is first-turn warmth
// (expert-load/graphs/alloc/clocks), not inherent compute. If it stays ~74: per-request
// cold-start effect persists (clocks or per-request init).
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
// front-perturbed: prepend one word -> every position shifts -> LCP ~1 -> full re-prefill
const sysVar = 'zebra ' + sys;
const reqBody = (s) => ({ model: 'x', messages: [{ role: 'system', content: s }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } });

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
async function appLogLines() { const t = await (await fetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, { signal: AbortSignal.timeout(30000) })).text(); return t.split('\n'); }

(async () => {
  const h = await fetch(`${API}/health`, { signal: AbortSignal.timeout(8000) });
  if (!h.ok) throw new Error('not healthy');
  const before = await appLogLines();
  log(`log lines before: ${before.length}`);

  log('--- VARIANT: front-perturbed full re-prefill (same boot, warm everything) ---');
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reqBody(sysVar)), signal: AbortSignal.timeout(600000) });
  const j = await res.json();
  const t = j.timings || {};
  log(`VARIANT: wall ${((Date.now() - w0) / 1000).toFixed(2)}s prompt_n ${t.prompt_n} cache_n ${t.cache_n} prompt_ms ${Math.round(t.prompt_ms || 0)} prefill ${t.prompt_per_second ? t.prompt_per_second.toFixed(1) : '-'} tok/s content="${(j.choices?.[0]?.message?.content || '').slice(0, 30)}"`);

  await sleep(1500);
  const after = await appLogLines();
  const diff = after.slice(before.length - 1);
  const prog = diff.filter((l) => l.includes('prompt processing') || l.includes('print_timing') || l.includes('moe_cache') || l.includes('inflight'));
  console.log('--- log diff (timing/progress/moe lines) ---');
  for (const l of prog) console.log(l);
  require('fs').writeFileSync('D:/AIProjects/PS5LM/bench/cold-prefill-k1-variant.logdiff.txt', diff.join('\n'));
  log(`saved bench/cold-prefill-k1-variant.logdiff.txt (${diff.length} lines)`);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
