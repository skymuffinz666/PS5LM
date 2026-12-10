'use strict';
// Focused probe: why did the tools-shaped test show cached=0 but fast wall time?
// Ground truth = wall clock + server metric deltas (prompt_tokens_total,
// prompt_tokens_cached_total, prompt_seconds_total) around each request.
const API = 'http://192.168.1.44:8081';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
async function metrics() {
  const t = await (await fetch(`${API}/metrics`, { signal: AbortSignal.timeout(8000) })).text();
  const m = {};
  for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
  return m;
}
async function timed(label, body) {
  const a = await metrics();
  const w0 = Date.now();
  const r = await fetch(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) });
  const j = await r.json();
  const wall = (Date.now() - w0) / 1000;
  await sleep(1500);
  const b = await metrics();
  const d = { prompt_n: b.prompt_tokens_total - a.prompt_tokens_total, cached: b.prompt_tokens_cached_total - a.prompt_tokens_cached_total, prompt_sec: +(b.prompt_seconds_total - a.prompt_seconds_total).toFixed(2) };
  const t = j.timings || {};
  console.log(`${label}: wall ${wall.toFixed(1)}s | metrics prompt_n ${d.prompt_n} cached ${d.cached} prompt_sec ${d.prompt_sec} | timings prompt_n ${t.prompt_n} cache_n ${t.cache_n} prompt_ms ${t.prompt_ms} ttft_ms ${t.cache_reuse ? '' : ''}${JSON.stringify(t).slice(0, 220)}`);
  return j;
}
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const tools = [{ type: 'function', function: { name: 'get_weather', description: 'Get weather for a city', parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } } }];
const base = { model: 'x', max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

(async () => {
  // T1: tools, identical user msg twice (isolates the tail-difference variable)
  await timed('T1a tools+sameTail', { ...base, messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], tools });
  await sleep(4000);
  await timed('T1b tools+sameTail', { ...base, messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], tools });
  await sleep(4000);
  // T2: tools, different tail (the B-pattern repeat)
  await timed('T2a tools+tailA', { ...base, messages: [{ role: 'system', content: sys }, { role: 'user', content: '[session a] Reply with exactly one word: ready.' }], tools });
  await sleep(4000);
  await timed('T2b tools+tailB', { ...base, messages: [{ role: 'system', content: sys }, { role: 'user', content: '[session b] Reply with exactly one word: ready.' }], tools });
  await sleep(4000);
  // T3: no tools, different tail (A-pattern control with tail difference)
  await timed('T3a notools+tailA', { ...base, messages: [{ role: 'system', content: sys }, { role: 'user', content: '[session a] Reply with exactly one word: ready.' }] });
  await sleep(4000);
  await timed('T3b notools+tailB', { ...base, messages: [{ role: 'system', content: sys }, { role: 'user', content: '[session b] Reply with exactly one word: ready.' }] });
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
