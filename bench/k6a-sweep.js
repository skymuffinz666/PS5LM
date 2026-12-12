'use strict';
// k6a: LLAMA_PREAD_THREADS sweep (env-only, zero rebuild).
// Hypothesis: the 8-worker pread pool on one fd hits a GameOS VFS convoy (bench-read: x4 collapse
// 55-118 MB/s vs x1 751-1392 MB/s cached). Fewer workers may speed the cold expert fill.
// Protocol: rounds [8,1,2,4] x 2 rounds (interleaved to average drift). Per sample:
//   upload env.txt -> quit -> launch -> wait health -> verify env in boot log -> COLD fixed
//   4043-tok prompt (streaming, true TTFT). Metric: TTFT vs k1 baseline 17.1-17.6 s (N=8 default).
// Restores prod env.txt at the end. Saves bench/k6a-sweep.json.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DIR = 'D:/AIProjects/PS5LM';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

// --- fixed prompt: IDENTICAL construction to cold-prefill-probe.js (deterministic) ---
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
async function appLog() { return jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000); }

async function uploadEnv(content) {
  const size = Buffer.byteLength(content);
  const prepBody = 'path=' + enc('/data/PS5LM') + '&src=' + enc('env.txt') +
    '&total=' + size + '&count=1&rels=' + enc('env.txt') + '&sizes=' + size + '&overwrite=1';
  const prepRaw = await jfetch(`${MGR}/api/upload/prepare`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: prepBody });
  const prep = JSON.parse(prepRaw);
  if (!prep.task_id) throw new Error('prepare failed: ' + prepRaw);
  await jfetch(`${MGR}/api/upload-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': prep.task_id, 'X-WFM-Path': enc('/data/PS5LM'), 'X-WFM-Rel': 'env.txt', 'X-WFM-Size': String(size), 'X-WFM-Overwrite': '1' },
    body: content,
  }, 30000);
  await jfetch(`${MGR}/api/upload/finish?task_id=${prep.task_id}`, { method: 'POST' });
}

async function restart() {
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 90000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    await sleep(3000);
    const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
    if ((list.entries || []).some((e) => e.name === 'quit')) {
      await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') });
    }
  }
  const tLaunch = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(P_ELF) }, 30000);
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  const bootS = +((Date.now() - tLaunch) / 1000).toFixed(1);
  await sleep(3000);
  return bootS;
}

// streaming request -> true TTFT (first content delta) + wall + server timings
async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(600000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null; let finalTimings = null; let chunks = 0;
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
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (ttftMs === null && delta && delta.content) ttftMs = now - w0;
      if (j.timings) finalTimings = j.timings;
    }
  }
  const wall = (Date.now() - w0) / 1000;
  const out = { label, wall_s: +wall.toFixed(2), ttft_ms: ttftMs, chunks, timings: finalTimings };
  log(`${label}: wall ${out.wall_s}s ttft ${ttftMs}ms timings=${finalTimings ? JSON.stringify(finalTimings).slice(0, 200) : 'NONE'}`);
  return out;
}

(async () => {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const result = { ts, hypothesis: 'LLAMA_PREAD_THREADS vs cold-fill TTFT (k6a sweep)', baseline_k1_ttft_ms: [17608, 17095], samples: [] };

  log('--- pre-state ---');
  log('healthy=' + (await health()));

  const CONFS = [8, 1, 2, 4];
  for (const round of [1, 2]) {
    for (const n of CONFS) {
      const envLines = ['LLAMA_COMPACT_KPOOL=1'];
      if (n !== 8) envLines.push('LLAMA_PREAD_THREADS=' + n);
      const envContent = envLines.join('\n') + '\n\n'; // trailing blank: harmless, guards last-line loss
      log(`=== round ${round} N=${n} (control=${n === 8}) : upload env -> restart ===`);
      await uploadEnv(envContent);
      const bootS = await restart();
      // verify env actually took effect
      const logTxt = await appLog();
      const envLinesSeen = logTxt.split('\n').filter((l) => /^.*ps5lm-app: env /.test(l)).slice(-4);
      const preadSeen = envLinesSeen.some((l) => l.includes('LLAMA_PREAD_THREADS'));
      const expectedPread = n !== 8;
      const envOk = preadSeen === expectedPread;
      log(`boot ${bootS}s; env lines: ${JSON.stringify(envLinesSeen)}; PREAD_THREADS ${preadSeen ? 'present' : 'absent'} (expected ${expectedPread ? 'present' : 'absent'}) -> ${envOk ? 'OK' : 'MISMATCH'}`);
      const cold = await timedStream(`r${round}n${n}-cold`);
      result.samples.push({ round, n, boot_to_ready_s: bootS, env_ok: envOk, env_lines: envLinesSeen, cold });
      fs.writeFileSync(`${DIR}/bench/k6a-sweep.json`, JSON.stringify(result, null, 1));
    }
  }

  // restore prod env
  log('--- restore prod env.txt (LLAMA_COMPACT_KPOOL=1) ---');
  await uploadEnv('LLAMA_COMPACT_KPOOL=1\n\n');
  result.env_restored = true;

  // summary
  log('=== SUMMARY (TTFT ms; baseline k1 N=8: 17608 / 17095) ===');
  for (const n of CONFS) {
    const vals = result.samples.filter((s) => s.n === n).map((s) => s.cold.ttft_ms);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    log(`N=${n}${n === 8 ? ' (control)' : '       '}: ${vals.map((v) => v + 'ms').join(', ')} avg ${Math.round(avg)}ms`);
  }
  fs.writeFileSync(`${DIR}/bench/k6a-sweep.json`, JSON.stringify(result, null, 1));
  log('saved bench/k6a-sweep.json');
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
