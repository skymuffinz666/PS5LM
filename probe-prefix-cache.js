'use strict';
// Probe (2026-12-10): does v0.11.1 reuse the prompt cache across separate
// conversations? The #159 bench reported cached=0 for conversation B (new
// conversation, same prefix) on v0.11.1. This checks whether that was a harness
// artifact or real behavior, using (a) a plain repeat and (b) an OpenCode-shaped
// request (system message + tools array + chat template kwargs).
const API = 'http://192.168.1.44:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);

async function metrics() {
  const t = await (await fetch(`${API}/metrics`, { signal: AbortSignal.timeout(8000) })).text();
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
async function chat(body) {
  const r = await fetch(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) });
  return r.json();
}
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };

(async () => {
  const prefix = mkPrefix(4000); // ~5-6k tokens
  const sys = 'You are a helpful coding agent. ' + prefix;
  const tools = [{ type: 'function', function: { name: 'get_weather', description: 'Get weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } } }];

  // --- test A: plain repeat (same messages, max_tokens 8) ---
  const mk = (extra) => Object.assign({ model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } }, extra);
  let m0 = await metrics(); await sleep(1000);
  let j1 = await chat(mk());
  await sleep(2000); let m1 = await metrics();
  await sleep(4000); // idle gap like between conversations
  let j2 = await chat(mk());
  await sleep(2000); let m2 = await metrics();
  console.log('A1 prompt_n', j1.timings && j1.timings.prompt_n, 'cached', j1.timings && j1.timings.cache_n, '| metrics d-cached', m1.prompt_tokens_cached_total - m0.prompt_tokens_cached_total);
  console.log('A2 prompt_n', j2.timings && j2.timings.prompt_n, 'cached', j2.timings && j2.timings.cache_n, '| metrics d-cached', m2.prompt_tokens_cached_total - m1.prompt_tokens_cached_total);
  console.log('A2 prefill tok/s', j2.timings && j2.timings.prompt_per_second);

  // --- test B: OpenCode-shaped (tools array + different user msg tail) ---
  await sleep(4000);
  const mkB = (uid) => ({ model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: `[session ${uid}] Reply with exactly one word: ready.` }], tools, max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
  m0 = await metrics(); await sleep(1000);
  j1 = await chat(mkB('1'));
  await sleep(2000); m1 = await metrics();
  await sleep(4000);
  j2 = await chat(mkB('2'));
  await sleep(2000); m2 = await metrics();
  console.log('B1 prompt_n', j1.timings && j1.timings.prompt_n, 'cached', j1.timings && j1.timings.cache_n, '| metrics d-cached', m1.prompt_tokens_cached_total - m0.prompt_tokens_cached_total);
  console.log('B2 prompt_n', j2.timings && j2.timings.prompt_n, 'cached', j2.timings && j2.timings.cache_n, '| metrics d-cached', m2.prompt_tokens_cached_total - m1.prompt_tokens_cached_total);
  console.log('B2 prefill tok/s', j2.timings && j2.timings.prompt_per_second);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
