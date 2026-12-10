'use strict';
// Cold-start probe: restart the server, then measure the FIRST ~4k-token request
// (cold expert cache, MoE streams from /data) vs the identical repeat (warm).
// Answers: how much does the first post-boot request pay, and would a warmup
// probe move that cost off the user?
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function timed(label, body) {
  const w0 = Date.now();
  const r = await fetch(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) });
  const j = await r.json();
  const wall = (Date.now() - w0) / 1000;
  const t = j.timings || {};
  console.log(`${label}: wall ${wall.toFixed(1)}s | prompt_n ${t.prompt_n} cache_n ${t.cache_n} prompt_ms ${Math.round(t.prompt_ms || 0)} prefill_tok_s ${t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : '-'}`);
  return wall;
}
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const req = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

(async () => {
  console.log('--- restart ---');
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 240000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    await sleep(3000);
    const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
    if ((list.entries || []).some((e) => e.name === 'quit')) await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') });
  }
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(P_ELF) });
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  await sleep(3000);
  console.log('--- cold: first request after boot ---');
  const c1 = await timed('COLD-first', req);
  console.log('--- warm: identical repeat ---');
  await sleep(2000);
  const c2 = await timed('WARM-repeat', req);
  console.log('--- cold-start tax on first request: ' + (c1 - c2).toFixed(1) + 's (approx; COLD includes full prefill, WARM is cache-hit) ---');
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
