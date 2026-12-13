'use strict';
// Lever #5 decomposition (follow-up to boot-warmup-probe.js: tax confirmed
// ~3.0 s, A=9864.5 / B=6854, n=2). Question: what warmup captures the tax?
//   boot 3: SHORT similar warmup (450-word prefix, stride+2, ~470 tok,
//           max_tokens 8) -> A3 (P1 = standard mkPrefix(4000) stride 0)
//   boot 4: FULL different-content warmup (repeated prose ~4000+ tok,
//           clearly different vocabulary) -> A4 (P1)
// Known baselines: no-warmup A = 9864.5 ms (n=2); full-similar B = 6854 ms
// (B in boots 1-2 IS "full similar warmup then novel prompt"). Interpretation:
//   A3 ~ 6854               -> tax is one-time init; a ~1 s short warmup suffices
//   A3 ~ 9865, A4 ~ 6854    -> tax needs full-scale (similar) warmup
//   A3 ~ 9865, A4 ~ 9865    -> tax is content-specific (expert-cache match);
//                              warmup cannot reliably capture it (user content
//                              unknown at boot) -> #5 weakens to partial
// Machinery identical to boot-warmup-probe.js. Title restart only; no env
// changes. Final state: APR production running, verified.
// Saves bench/boot-warmup-decompose.json.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const APR_ELF = '/data/PS5LM/launch-apr-production.elf';
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const BASE_NO_WARMUP = 9864.5; // boots 1-2 A mean
const BASE_FULL_SIMILAR = 6854; // boots 1-2 B mean
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = {
  ts: new Date().toISOString(), change: 'lever 5 decomposition: what warmup captures the ~3 s cold tax',
  baselines: { no_warmup_a_ms: BASE_NO_WARMUP, full_similar_b_ms: BASE_FULL_SIMILAR },
  boots: [],
};
const save = () => fs.writeFileSync(`${DIR}/bench/boot-warmup-decompose.json`, JSON.stringify(out, null, 1));

// --- same WORDS pool + P1 as boot-warmup-probe.js ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n, stride = 0) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[((i + stride) * 7919) % WORDS.length]); return w.join(' '); };
const USER = 'Reply with exactly one word: ready.';
const sysP1 = 'You are a helpful coding agent. ' + mkPrefix(4000, 0);            // A3/A4 prompt (identical to probe A)
const sysShort = 'You are a helpful coding agent. ' + mkPrefix(450, 2);          // boot 3 warmup: short, stride+2
const REPEAT = 'The quick brown fox jumps over the lazy dog. '.repeat(450);      // boot 4 warmup: full, different content
const sysFullDiff = 'You are a helpful coding agent. ' + REPEAT;
const mkReq = (sys) => ({ model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: USER }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
const reqP1 = mkReq(sysP1);
const reqShort = mkReq(sysShort);
const reqFullDiff = mkReq(sysFullDiff);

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

async function runBoot(boot, warmReq, warmLabel) {
  if (!await quietWindow()) throw new Error(`boot ${boot}: no quiet window in 10 min`);
  const bootS = await restartApr();
  // first-request guard: the warmup must be the first request after boot
  for (let attempt = 1; attempt <= 2; attempt++) {
    if ((await metric('prompt_tokens_total')) === '0') break;
    log(`boot ${boot}: user request first (attempt ${attempt}); waiting for idle`);
    if (!await waitForIdle(600000)) throw new Error(`boot ${boot}: console stayed busy 10 min`);
    if (attempt === 2) throw new Error(`boot ${boot}: user activity persists; skipped`);
    await restartApr();
  }
  const pt0 = +(await metric('prompt_tokens_total'));
  const w = await timedStream(`boot ${boot} warmup (${warmLabel})`, warmReq);
  if (!await waitForIdle()) throw new Error(`boot ${boot}: warmup did not settle`);
  await sleep(5000);
  const pt1 = +(await metric('prompt_tokens_total'));
  const a = await timedStream(`boot ${boot} A-after-warmup (P1)`, reqP1);
  if (!await waitForIdle()) throw new Error(`boot ${boot}: A did not settle`);
  const pt2 = +(await metric('prompt_tokens_total'));
  return {
    boot, boot_s: bootS, warm_label: warmLabel, warm_ttft_ms: w, a_ttft_ms: a,
    a_vs_no_warmup_ms: +(a - BASE_NO_WARMUP).toFixed(1),
    a_vs_full_similar_ms: +(a - BASE_FULL_SIMILAR).toFixed(1),
    prompt_tokens: { before: pt0, after_warm: pt1, after_a: pt2, warm_added: pt1 - pt0, a_added: pt2 - pt1 },
  };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/boot-warmup-decompose.log`, `decompose start ${out.ts}\n`);
  try {
    // sanity: warmups must not meaningfully share P1's prefix
    const wa = sysP1.split(' ');
    const cw = (s) => { const ws = s.split(' '); let c = 0; while (c < wa.length && wa[c] === ws[c]) c++; return c; };
    out.warmup_prefix_divergence = { short: cw(sysShort), full_diff: cw(sysFullDiff) };
    log(`warmup prefix divergence: short ${out.warmup_prefix_divergence.short}, full-diff ${out.warmup_prefix_divergence.full_diff} common words (expect ~6)`);
    if (!(await health())) throw new Error('llama-server not healthy at start');
    if ((await modelId()) !== APR_MODEL) throw new Error('wrong title running: ' + (await modelId()));

    const plan = [
      [3, reqShort, 'short-450w-stride2'],
      [4, reqFullDiff, 'full-repeated-prose'],
    ];
    for (const [boot, warmReq, warmLabel] of plan) {
      log(`=== boot ${boot}: warmup=${warmLabel} ===`);
      try {
        const r = await runBoot(boot, warmReq, warmLabel);
        out.boots.push(r); save();
        log(`boot ${boot}: warmup ${r.warm_ttft_ms} ms (+${r.prompt_tokens.warm_added} tok) | A-after ${r.a_ttft_ms} ms (+${r.prompt_tokens.a_added} tok) | vs no-warmup ${r.a_vs_no_warmup_ms} ms | vs full-similar ${r.a_vs_full_similar_ms} ms`);
      } catch (e) {
        out.boots.push({ boot, warm_label: warmLabel, error: e.message }); save();
        log(`boot ${boot}: ERROR ${e.message}`);
        if (!(await health()) || (await modelId()) !== APR_MODEL) { try { await restartApr(); } catch {} }
      }
    }

    // --- interpretation ---
    const b3 = out.boots.find((b) => b.boot === 3 && b.a_ttft_ms != null);
    const b4 = out.boots.find((b) => b.boot === 4 && b.a_ttft_ms != null);
    const near = (x, target, tol = 400) => x != null && Math.abs(x - target) <= tol;
    const lines = [];
    if (b3 && near(b3.a_ttft_ms, BASE_FULL_SIMILAR)) lines.push(`boot 3: SHORT warmup captures the tax (A3 ${b3.a_ttft_ms} ~ full-similar ${BASE_FULL_SIMILAR}) -> tax is one-time init; a ~1 s warmup suffices`);
    else if (b3 && near(b3.a_ttft_ms, BASE_NO_WARMUP)) lines.push(`boot 3: SHORT warmup captures NOTHING (A3 ${b3.a_ttft_ms} ~ no-warmup ${BASE_NO_WARMUP}) -> tax needs full-scale warmup`);
    else if (b3) lines.push(`boot 3: SHORT warmup partial (A3 ${b3.a_ttft_ms}, between ${BASE_FULL_SIMILAR} and ${BASE_NO_WARMUP})`);
    if (b4) {
      if (near(b4.a_ttft_ms, BASE_FULL_SIMILAR)) lines.push(`boot 4: FULL different-content warmup captures the tax (A4 ${b4.a_ttft_ms}) -> content match does NOT matter`);
      else if (near(b4.a_ttft_ms, BASE_NO_WARMUP)) lines.push(`boot 4: FULL different-content warmup captures NOTHING (A4 ${b4.a_ttft_ms}) -> tax is content-specific (expert-cache match)`);
      else lines.push(`boot 4: FULL different-content warmup partial (A4 ${b4.a_ttft_ms})`);
    }
    out.interpretation = lines;
    out.verdict = lines.length ? lines.join(' | ') : 'NO USABLE BOOTS';
    log(out.verdict);

    if (!(await health()) || (await modelId()) !== APR_MODEL) {
      log('final: production down or wrong title; relaunching');
      await restartApr();
    }
    out.final_state = (await health()) && (await modelId()) === APR_MODEL ? 'APR production running' : 'FINAL STATE CHECK FAILED';
    log(`final: ${out.final_state}`);
    save();
    console.log('\n================ LEVER 5 DECOMPOSITION ================');
    for (const b of out.boots) {
      if (b.a_ttft_ms == null) { console.log(`boot ${b.boot}: ERROR ${b.error}`); continue; }
      console.log(`boot ${b.boot} (${b.warm_label}): warmup ${b.warm_ttft_ms} ms (+${b.prompt_tokens.warm_added}) | A-after ${b.a_ttft_ms} ms (+${b.prompt_tokens.a_added}) | vs no-warmup ${b.a_vs_no_warmup_ms > 0 ? '+' : ''}${b.a_vs_no_warmup_ms} | vs full-similar ${b.a_vs_full_similar_ms > 0 ? '+' : ''}${b.a_vs_full_similar_ms}`);
    }
    console.log(`baselines: no-warmup A ${BASE_NO_WARMUP} / full-similar B ${BASE_FULL_SIMILAR}`);
    console.log(`INTERPRETATION: ${out.verdict}`);
    log('saved bench/boot-warmup-decompose.json');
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
