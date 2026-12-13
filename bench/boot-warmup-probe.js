'use strict';
// Lever #5: boot warmup, measurement-first. Question: does the FIRST request
// after boot pay a cold tax that subsequent novel-prompt requests do not?
//   TTFT_A >> TTFT_B  -> tax exists; a warmup request at the app's ready point
//                        (main.cpp:1353-1356) shifts it to boot time -> #5
//                        justified (needs a rebuild to implement).
//   TTFT_A ~ TTFT_B   -> the ~10 s is intrinsic per-prompt prefill cost;
//                        warmup would shift nothing -> retire #5, no rebuild.
// Per boot: quiet window -> graceful stop (apr-quit) -> relaunch
// launch-apr-production.elf -> health + model + FIRST-REQUEST GUARD
// (prompt_tokens_total==0, one idle-retry) -> request A (P1: standard
// mkPrefix(4000) system + one-word user turn, max_tokens 8 - construction
// identical to apr-knob-sweep.js, so TTFT_A is comparable to the 9854-9895 ms
// cold band) -> idle settle -> request B (P2: same length, word stride shifted
// by one index -> ~6-word common prefix, no meaningful cache reuse) -> record
// TTFTs + prompt_tokens deltas (confirms B recomputed, no cache artifact).
// 2 boots (n=2 pairs). Title restart only (fresh model load = the cold event);
// no console reboot, no env changes, nothing packaged. Verdict thresholds:
// |mean delta| <= 150 ms -> NO TAX (retire); >= 300 ms -> TAX (justify);
// between -> ambiguous. Final state: APR production running, verified.
// Saves bench/boot-warmup-probe.json.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const APR_ELF = '/data/PS5LM/launch-apr-production.elf';
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = {
  ts: new Date().toISOString(), change: 'lever 5: boot warmup - first-vs-second novel-prompt TTFT',
  construction: 'A = mkPrefix(4000) (knob-sweep identical), B = stride+1 (no cache reuse); max_tokens 8, first-delta TTFT',
  boots: [],
};
const save = () => fs.writeFileSync(`${DIR}/bench/boot-warmup-probe.json`, JSON.stringify(out, null, 1));

// --- fixed prompt: identical WORDS/mkPrefix(4000) to apr-knob-sweep.js; P2 shifts the stride ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const mkPrefix2 = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[((i + 1) * 7919) % WORDS.length]); return w.join(' '); };
const USER = 'Reply with exactly one word: ready.';
const sysA = 'You are a helpful coding agent. ' + mkPrefix(4000);
const sysB = 'You are a helpful coding agent. ' + mkPrefix2(4000);
const mkReq = (sys) => ({ model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: USER }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
const reqA = mkReq(sysA);
const reqB = mkReq(sysB);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { return (await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; } }
async function modelId() { return (JSON.parse(await jfetch(`${API}/v1/models`))).data[0].id; }
async function metric(k) {
  const m = await jfetch(`${API}/metrics`);
  const l = m.split('\n').find((x) => x.startsWith(`llamacpp:${k} `));
  return l && l.split(' ')[1];
}
async function idle() {
  const slots = JSON.parse(await jfetch(`${API}/slots`));
  return slots.length === 1 && slots[0].is_processing === false &&
    (await metric('requests_processing')) === '0' && (await metric('requests_deferred')) === '0';
}
async function quietWindow(capMs = 600000) {
  const end = Date.now() + capMs;
  let since;
  for (;;) {
    if (await idle()) { since ??= Date.now(); if (Date.now() - since >= 20000) return true; }
    else since = undefined;
    if (Date.now() >= end) return false;
    await sleep(3000);
  }
}
async function waitForIdle(capMs = 90000) {
  const end = Date.now() + capMs;
  while (Date.now() < end) { if (await idle()) return true; await sleep(2000); }
  return false;
}

async function restartApr() {
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${encodeURIComponent('/data/PS5LM')}&name=apr-quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 120000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    if (await health()) throw new Error('title did not exit via apr-quit');
    await sleep(3000);
    try { await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + encodeURIComponent('/data/PS5LM/apr-quit') }); } catch {}
  }
  const tLaunch = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + encodeURIComponent(APR_ELF) }, 30000);
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  if ((await modelId()) !== APR_MODEL) throw new Error('wrong model after launch: ' + (await modelId()));
  await sleep(3000);
  return +((Date.now() - tLaunch) / 1000).toFixed(1);
}

// streaming request -> true TTFT (first content delta); identical to apr-knob-sweep.js
async function timedStream(label, body) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, stream: true }), signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null;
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
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (ttftMs === null && delta && delta.content) ttftMs = Date.now() - w0;
    }
  }
  log(`${label}: ttft ${ttftMs}ms`);
  if (ttftMs === null) throw new Error(`${label}: no first token`);
  return ttftMs;
}

async function runBoot(boot) {
  if (!await quietWindow()) throw new Error(`boot ${boot}: no quiet window in 10 min`);
  const bootS = await restartApr();
  // first-request guard: A must be the first request after boot
  for (let attempt = 1; attempt <= 2; attempt++) {
    if ((await metric('prompt_tokens_total')) === '0') break;
    log(`boot ${boot}: user request first (attempt ${attempt}); waiting for idle`);
    if (!await waitForIdle(600000)) throw new Error(`boot ${boot}: console stayed busy 10 min`);
    if (attempt === 2) throw new Error(`boot ${boot}: user activity persists; skipped`);
    await restartApr();
  }
  const pt0 = +(await metric('prompt_tokens_total'));
  const a = await timedStream(`boot ${boot} A (first)`, reqA);
  if (!await waitForIdle()) throw new Error(`boot ${boot}: A did not settle`);
  await sleep(5000); // settle
  const pt1 = +(await metric('prompt_tokens_total'));
  const b = await timedStream(`boot ${boot} B (second, novel)`, reqB);
  if (!await waitForIdle()) throw new Error(`boot ${boot}: B did not settle`);
  const pt2 = +(await metric('prompt_tokens_total'));
  return {
    boot, boot_s: bootS, a_ttft_ms: a, b_ttft_ms: b, delta_ms: b - a,
    prompt_tokens: { before: pt0, after_a: pt1, after_b: pt2, a_added: pt1 - pt0, b_added: pt2 - pt1 },
  };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/boot-warmup-probe.log`, `boot warmup probe start ${out.ts}\n`);
  try {
    // prefix-divergence sanity: B must not meaningfully share A's prefix
    const wa = sysA.split(' '), wb = sysB.split(' ');
    let common = 0; while (common < wa.length && wa[common] === wb[common]) common++;
    out.common_prefix_words = common;
    log(`prefix divergence: ${common} common leading words (expect ~6-7); A ${wa.length} words, B ${wb.length}`);
    if (common > 50) throw new Error('P1/P2 share too much prefix; cache would confound the test');

    if (!(await health())) throw new Error('llama-server not healthy at start - start APR production first (prod.mjs start)');
    if ((await modelId()) !== APR_MODEL) throw new Error('wrong title running: ' + (await modelId()));

    for (const boot of [1, 2]) {
      log(`=== boot ${boot} ===`);
      try {
        const r = await runBoot(boot);
        out.boots.push(r); save();
        log(`boot ${boot}: A ${r.a_ttft_ms} ms / B ${r.b_ttft_ms} ms / delta ${r.delta_ms} ms | prompt_tokens +${r.prompt_tokens.a_added} (A) +${r.prompt_tokens.b_added} (B)`);
      } catch (e) {
        out.boots.push({ boot, error: e.message }); save();
        log(`boot ${boot}: ERROR ${e.message}`);
        // best-effort: make sure production is up before the next boot attempt
        if (!(await health()) || (await modelId()) !== APR_MODEL) { try { await restartApr(); } catch {} }
      }
    }

    // --- verdict ---
    const bs = out.boots.filter((b) => b.a_ttft_ms != null);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    if (bs.length) {
      out.mean_a_ms = +mean(bs.map((b) => b.a_ttft_ms)).toFixed(1);
      out.mean_b_ms = +mean(bs.map((b) => b.b_ttft_ms)).toFixed(1);
      out.mean_delta_ms = +(out.mean_b_ms - out.mean_a_ms).toFixed(1);
      out.per_boot_delta_ms = bs.map((b) => b.delta_ms);
      const d = out.mean_delta_ms;
      const consistent = bs.length >= 2 && bs.every((b) => Math.sign(b.delta_ms) === Math.sign(d));
      out.verdict = d <= -300 ? `COLD TAX CONFIRMED (B faster by ${-d} ms): first request pays extra; boot warmup would shift it to boot time; #5 justified (rebuild)`
        : d >= 300 ? `FIRST REQUEST SLOWER-BY-DESIGN? B slower by +${d} ms (unexpected direction; inspect)`
        : Math.abs(d) <= 150 ? `NO COLD TAX: first vs second novel-prompt TTFT within ${Math.abs(d)} ms (noise band ~27-41 ms); the ~10 s is intrinsic per-prompt prefill cost; boot warmup shifts nothing; retire #5 without a rebuild`
        : `AMBIGUOUS (${d} ms, ${bs.length} boots, consistent=${consistent}): between noise and adoption bars; consider more boots or a console-reboot arm`;
    } else out.verdict = 'NO USABLE BOOTS';
    log(out.verdict);

    // final state: production must be running (nothing was changed except restarts)
    if (!(await health()) || (await modelId()) !== APR_MODEL) {
      log('final: production down or wrong title; relaunching');
      await restartApr();
    }
    out.final_state = (await health()) && (await modelId()) === APR_MODEL ? 'APR production running' : 'FINAL STATE CHECK FAILED';
    log(`final: ${out.final_state}`);
    save();
    console.log('\n================ LEVER 5 BOOT WARMUP PROBE ================');
    for (const b of bs) console.log(`boot ${b.boot}: A ${b.a_ttft_ms} ms | B ${b.b_ttft_ms} ms | delta ${b.delta_ms} ms | prompt_tokens +${b.prompt_tokens.a_added}/+${b.prompt_tokens.b_added}`);
    console.log(`means: A ${out.mean_a_ms} / B ${out.mean_b_ms} / delta ${out.mean_delta_ms} ms`);
    console.log(`VERDICT: ${out.verdict}`);
    log('saved bench/boot-warmup-probe.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    try {
      if (!(await health()) || (await modelId()) !== APR_MODEL) await restartApr();
      out.final_state = `APR production restored after fatal: ${e.message}`;
    } catch (e2) { out.final_state = `RECOVERY FAILED: ${e2.message}`; }
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
