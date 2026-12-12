'use strict';
// Cold-prefill investigation probe (k1 prod, unchanged args/eboot/env).
// Protocol: restart -> COLD first request (fixed deterministic ~4k prompt, streaming for true TTFT)
//           -> WARM replay (same prompt, non-streaming for full timings/cache_n).
// Captures: client-side TTFT/wall, server timings, /metrics before-after, app.log diff
// (print_timing + "prompt processing" progress + llama_moe_cache shadow-live/profile lines).
// Writes bench/cold-prefill-k1-<ts>.json and bench/cold-prefill-k1-<ts>.logdiff.txt
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DIR = 'D:/AIProjects/PS5LM';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

// --- fixed prompt: IDENTICAL construction to probe-coldstart.js (deterministic) ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);

async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function metrics() {
  try {
    const t = await (await fetch(`${API}/metrics`, { signal: AbortSignal.timeout(15000) })).text();
    const m = {};
    for (const line of t.split('\n')) { const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/); if (mt) m[mt[1]] = parseFloat(mt[2]); }
    return m;
  } catch { return {}; }
}
async function appLog() { return (await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000)); }

// streaming request -> true TTFT (first SSE chunk carrying a delta) + wall; tries to grab timings from final chunk
async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(600000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null; let finalTimings = null; let chunks = 0; let firstByteMs = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let ix;
    while ((ix = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, ix).trim(); buf = buf.slice(ix + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      let j; try { j = JSON.parse(payload); } catch { continue; }
      chunks++;
      const now = Date.now();
      if (firstByteMs === null) firstByteMs = now - w0;
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (ttftMs === null && delta && delta.content) ttftMs = now - w0;  // first CONTENT delta = true TTFT (role-only chunks arrive pre-generation)
      if (j.timings) finalTimings = j.timings;
      if (j.usage) finalTimings = finalTimings || {}; if (j.usage) finalTimings.usage = j.usage;
    }
  }
  const wall = (Date.now() - w0) / 1000;
  const out = { label, wall_s: +wall.toFixed(2), first_byte_ms: firstByteMs, ttft_ms: ttftMs, chunks, timings: finalTimings };
  log(`${label}: wall ${out.wall_s}s ttft ${ttftMs}ms first_byte ${firstByteMs}ms chunks ${chunks} timings=${finalTimings ? JSON.stringify(finalTimings).slice(0, 220) : 'NONE'}`);
  return out;
}
async function timedNonStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody), signal: AbortSignal.timeout(600000),
  });
  const j = await res.json();
  const wall = (Date.now() - w0) / 1000;
  const t = j.timings || {};
  const out = { label, wall_s: +wall.toFixed(2), prompt_n: t.prompt_n, cache_n: t.cache_n, prompt_ms: t.prompt_ms, prefill_tok_s: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null, predicted_per_second: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null, content: (j.choices && j.choices[0] && j.choices[0].message.content || '').slice(0, 40) };
  log(`${label}: wall ${out.wall_s}s prompt_n ${out.prompt_n} cache_n ${out.cache_n} prompt_ms ${Math.round(out.prompt_ms || 0)} prefill ${out.prefill_tok_s} tok/s content="${out.content}"`);
  return out;
}

(async () => {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const result = { ts, prod: { eboot: 'k1 f308a502 (expected)', args: 'unchanged', env: 'LLAMA_COMPACT_KPOOL=1' } };

  log('--- pre-state ---');
  result.health_before = await health();
  result.metrics_before = await metrics();
  const logBefore = await appLog();
  result.log_lines_before = logBefore.split('\n').length;
  log(`healthy=${result.health_before} metrics_keys=${Object.keys(result.metrics_before).length} log_lines=${result.log_lines_before}`);

  log('--- restart (quit -> launch -> wait health) ---');
  if (result.health_before) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 240000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    await sleep(3000);
    const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
    if ((list.entries || []).some((e) => e.name === 'quit')) { await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') }); log('quit residue deleted'); }
  }
  const tLaunch = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(P_ELF) });
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  result.boot_to_ready_s = +((Date.now() - tLaunch) / 1000).toFixed(1);
  await sleep(3000);
  log(`ready after ${result.boot_to_ready_s}s`);
  const logAfterBoot = await appLog();
  result.log_lines_after_boot = logAfterBoot.split('\n').length;

  log('--- COLD: first request after boot (streaming, true TTFT) ---');
  result.cold = await timedStream('COLD');

  log('--- WARM: identical replay (non-streaming, full timings) ---');
  await sleep(2000);
  result.warm = await timedNonStream('WARM');

  log('--- post-state ---');
  await sleep(1000);
  result.metrics_after = await metrics();
  const logAfter = await appLog();
  const linesAfter = logAfter.split('\n');
  result.log_lines_after = linesAfter.length;
  // diff: everything logged from boot-line onward is in logAfterBoot..logAfter; cold+warm window = after boot
  const diff = linesAfter.slice(result.log_lines_after_boot - 1);
  fs.writeFileSync(`${DIR}/bench/cold-prefill-k1-${ts}.logdiff.txt`, diff.join('\n'));
  result.logdiff_lines = diff.length;
  fs.writeFileSync(`${DIR}/bench/cold-prefill-k1-${ts}.json`, JSON.stringify(result, null, 1));
  log(`saved bench/cold-prefill-k1-${ts}.{json,logdiff.txt} (logdiff ${diff.length} lines)`);

  // summary
  const mb = result.metrics_before, ma = result.metrics_after;
  log('--- metrics delta (post-boot counters reset on restart; after = cold+warm only) ---');
  for (const k of ['prompt_tokens_total', 'prompt_tokens_cached_total', 'prompt_seconds_total', 'tokens_predicted_total', 'tokens_predicted_seconds_total', 'n_decode_total']) {
    if (ma[k] !== undefined) log(`  ${k}: ${ma[k]}`);
  }
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
