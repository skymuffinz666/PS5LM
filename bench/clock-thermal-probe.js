'use strict';
// Lever #3: GPU clock / thermal probe - is sustained decode clock/thermal bound?
// Instrument: ps5-exporter v0.2.0 Prometheus metrics on port 9100 (the app sends its
// bundled copy to elfldr:9021 and scrapes it ~1/s - stats.cpp:432-463). Working
// collectors: ps5_temperature_celsius{cpu,soc0..15}, ps5_cpu_frequency_hertz,
// ps5_fan_duty_ratio. The soc_power collector flags success=0 but its raw value
// matches the app's soc_watts() scale (low 32 bits = milliwatts, valid 1000..350000;
// stats.cpp:49-52; app comment: 22 W idle, 86 W generating) - we scale it the same
// way and treat it as indicative only unless it moves plausibly under load.
// No GPU clock metric exists; the PS5 APU is one thermal/clock domain, so CPU
// frequency + SoC temps are the available proxy for GPU throttling.
// Protocol: preflight (health + model + exporter) -> quiet window -> per round:
//   idle characterization (4 samples @2.5 s) -> sustained decode request (same
//   WORDS/mkPrefix(4000) system prefix as apr-knob-sweep.js, long-essay user turn,
//   max_tokens 1536, stream include_usage) with a 1 Hz exporter scrape across
//   prefill+decode+12 s cooldown -> per-phase sensor stats.
// Verdict inputs: in-run decode decay (first vs second half tok/s - the most direct
// thermal-throttle evidence), freq drop vs idle, SoC rise vs idle, peak SoC temp,
// fan response, watts response. Bound iff decay >= 10% OR freq drop >= 5% OR
// SoC peak >= 80 C in any round; else compute/memory bound (lever negative).
// ZERO env/title changes; final health+model check only. Saves bench/clock-thermal-probe.json.
const fs = require('fs');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const EXP = 'http://192.168.1.44:9100';
const DIR = 'D:/AIProjects/PS5LM';
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = {
  ts: new Date().toISOString(), change: 'lever 3: clock/thermal probe of sustained decode',
  instrument: 'ps5-exporter 0.2.0 @9100; watts scaled as stats.cpp soc_watts() (low32 mW, 1..350 W)',
  rounds: [],
};
const save = () => fs.writeFileSync(`${DIR}/bench/clock-thermal-probe.json`, JSON.stringify(out, null, 1));

// --- fixed prompt: identical WORDS/mkPrefix(4000) to paired-apr-model.js / apr-knob-sweep.js ---
const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = {
  model: 'x',
  messages: [
    { role: 'system', content: sys },
    { role: 'user', content: 'Write a detailed technical essay of at least 1200 words on the history and engineering of game console hardware from 1970 to 2026: CPU architectures, GPU pipelines, memory subsystems, and the power and thermal constraints that shaped each generation. Cover every major console generation in order.' },
  ],
  max_tokens: 1536, temperature: 0,
  chat_template_kwargs: { enable_thinking: false },
  stream_options: { include_usage: true },
};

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

// --- exporter scrape; watts scaled exactly as the app's soc_watts() ---
async function scrape() {
  const s = { t: Date.now() };
  try {
    const txt = await (await fetch(`${EXP}/metrics`, { signal: AbortSignal.timeout(3000) })).text();
    const num = (re) => { const m = txt.match(re); return m ? +m[1] : null; };
    const socs = [];
    for (const m of txt.matchAll(/^ps5_temperature_celsius\{sensor="soc\d+"\} ([\d.]+)$/gm)) socs.push(+m[1]);
    s.cpuT = num(/^ps5_temperature_celsius\{sensor="cpu"\} ([\d.]+)$/m);
    s.socMin = socs.length ? Math.min(...socs) : null;
    s.socMax = socs.length ? Math.max(...socs) : null;
    s.socAvg = socs.length ? +(socs.reduce((a, b) => a + b, 0) / socs.length).toFixed(1) : null;
    s.freq = num(/^ps5_cpu_frequency_hertz (\d+)$/m);
    s.fan = num(/^ps5_fan_duty_ratio ([\d.]+)$/m);
    const raw = num(/^ps5_soc_power_raw_value (\d+)$/m);
    if (raw != null) {
      const mw = Number(BigInt.asUintN(32, BigInt(raw)));
      s.watts = mw >= 1000 && mw <= 350000 ? +(mw / 1000).toFixed(1) : null;
      s.powerRaw = raw;
    }
    s.scrapes = num(/^ps5_exporter_scrapes_total (\d+)$/m);
  } catch (e) { s.err = e.message.slice(0, 50); }
  return s;
}

// --- sensor stats over a scrape window [lo,hi] ms relative to w0 ---
function phaseStats(series, w0, lo, hi) {
  const s = series.filter((x) => !x.err && x.t - w0 >= lo && x.t - w0 <= hi);
  const col = (k) => s.map((x) => x[k]).filter((v) => v != null);
  const mn = (a) => (a.length ? Math.min(...a) : null);
  const mx = (a) => (a.length ? Math.max(...a) : null);
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const box = (k) => ({ min: mn(col(k)), max: mx(col(k)) });
  return {
    n: s.length, cpuT: box('cpuT'), socMax: box('socMax'),
    socAvgMean: mean(col('socAvg')) != null ? +mean(col('socAvg')).toFixed(1) : null,
    freq: { min: mn(col('freq')), max: mx(col('freq')), mean: mean(col('freq')) != null ? Math.round(mean(col('freq'))) : null },
    fan: box('fan'), watts: box('watts'),
  };
}

// --- one sustained-decode round with concurrent 1 Hz scraping ---
async function sustainedRun(round) {
  const series = [];
  let scraping = false;
  const iv = setInterval(async () => {
    if (scraping) return; scraping = true;
    try { series.push(await scrape()); } catch { /* keep going */ } finally { scraping = false; }
  }, 1000);
  const w0 = Date.now();
  let ttft = null, end = null, chars = 0, tokens = null, finish = null;
  const chunkLog = []; // [dtMs, cumChars] per content chunk
  try {
    const res = await fetch(`${API}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(300000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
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
        const ch = j.choices && j.choices[0];
        const delta = ch && ch.delta;
        if (delta && delta.content) {
          chars += delta.content.length;
          const dt = Date.now() - w0;
          if (ttft === null) { ttft = dt; }
          chunkLog.push([dt, chars]);
        }
        if (ch && ch.finish_reason) finish = ch.finish_reason;
        if (j.usage && j.usage.completion_tokens != null) tokens = j.usage.completion_tokens;
      }
    }
    end = Date.now() - w0;
    await sleep(12000); // cooldown tail with scraping still live
  } finally {
    clearInterval(iv);
    try { series.push(await scrape()); } catch { /* ignore */ }
  }
  if (ttft === null) throw new Error('no first token');
  const genMs = end - ttft;
  const cPT = tokens && chars ? chars / tokens : null; // chars per token
  // temporal split at the char midpoint
  let tMid = null, charsMid = 0;
  for (const [dt, c] of chunkLog) { if (c >= chars / 2) { tMid = dt; charsMid = c; break; } }
  const half = (c0, c1, t0, t1) => (c1 > c0 && t1 > t0 && cPT) ? +(((c1 - c0) / cPT) / ((t1 - t0) / 1000)).toFixed(2) : null;
  const decodeTps = tokens ? +(tokens / (genMs / 1000)).toFixed(2) : null;
  const h1 = half(0, charsMid, ttft, tMid);
  const h2fixed = (charsMid != null && tMid != null && cPT) ? +(((chars - charsMid) / cPT) / ((end - tMid) / 1000)).toFixed(2) : null;
  const decayPct = (h1 && h2fixed) ? +(((h1 - h2fixed) / h1) * 100).toFixed(1) : null;
  const pre = phaseStats(series, w0, 0, ttft);
  const dcd = phaseStats(series, w0, ttft, end);
  const coo = phaseStats(series, w0, end, end + 12000);
  return {
    round, ttft_ms: ttft, gen_ms: genMs, total_ms: end,
    tokens, chars, chars_per_tok: cPT ? +cPT.toFixed(2) : null, finish,
    decode_toks_s: decodeTps, half1_toks_s: h1, half2_toks_s: h2fixed, decay_pct: decayPct,
    prefill: pre, decode: dcd, cooldown: coo,
    chunk_log: chunkLog,
    series: series.map(({ t, ...rest }) => ({ dt: t - w0, ...rest })),
  };
}

(async () => {
  fs.writeFileSync(`${DIR}/bench/clock-thermal-probe.log`, `clock/thermal probe start ${out.ts}\n`);
  try {
    // preflight: read-only probe; refuse to run against a wrong/dead target
    if (!(await health())) throw new Error('llama-server not healthy - start APR production first (prod.mjs start)');
    if ((await modelId()) !== APR_MODEL) throw new Error('wrong title running: ' + (await modelId()));
    const probe = await scrape();
    if (probe.err || probe.cpuT == null) throw new Error('ps5-exporter not reachable on 9100: ' + (probe.err || 'no cpu temp in scrape'));
    log(`preflight ok; exporter idle: cpuT ${probe.cpuT}C socMax ${probe.socMax}C freq ${probe.freq} Hz fan ${probe.fan} watts ${probe.watts} W`);

    for (const round of [1, 2]) {
      if (!await quietWindow()) {
        log(`round ${round}: SKIPPED (no quiet window in 10 min)`);
        out.rounds.push({ round, skipped: 'busy' }); save(); continue;
      }
      log(`=== round ${round}: idle characterization ===`);
      const idleSeries = [];
      for (let i = 0; i < 4; i++) { idleSeries.push(await scrape()); await sleep(2500); }
      const idle = phaseStats(idleSeries, idleSeries[0].t, 0, idleSeries[3].t - idleSeries[0].t);
      log(`  idle: cpuT ${idle.cpuT.min}-${idle.cpuT.max}C socMax ${idle.socMax.min}-${idle.socMax.max}C freq ${idle.freq.min} Hz fan ${idle.fan.min}-${idle.fan.max} watts ${idle.watts.min}-${idle.watts.max} W`);
      log(`=== round ${round}: sustained decode with 1 Hz scrape ===`);
      const r = await sustainedRun(round);
      r.idle = idle;
      r.freq_drop_pct = (idle.freq.mean && r.decode.freq.min) ? +(((idle.freq.mean - r.decode.freq.min) / idle.freq.mean) * 100).toFixed(2) : null;
      r.soc_rise_c = (idle.socMax.max != null && r.decode.socMax.max != null) ? +(r.decode.socMax.max - idle.socMax.max).toFixed(1) : null;
      out.rounds.push(r); save();
      log(`  ttft ${r.ttft_ms} ms, gen ${r.gen_ms} ms, ${r.tokens} tok (${r.finish}), ${r.decode_toks_s} tok/s (h1 ${r.half1_toks_s} / h2 ${r.half2_toks_s}, decay ${r.decay_pct}%)`);
      log(`  decode phase: socMax ${r.decode.socMax.min}-${r.decode.socMax.max}C (rise ${r.soc_rise_c}C vs idle), freq ${r.decode.freq.min}-${r.decode.freq.max} Hz (drop ${r.freq_drop_pct}%), fan ${r.decode.fan.min}-${r.decode.fan.max}, watts ${r.decode.watts.min}-${r.decode.watts.max} W`);
      if (round === 1) { log('cooling 60 s between rounds'); await sleep(60000); }
    }

    // --- verdict ---
    const rs = out.rounds.filter((r) => r.ttft_ms != null);
    const freqVals = new Set();
    for (const r of rs) {
      for (const ph of [r.idle, r.prefill, r.decode, r.cooldown]) {
        if (ph && ph.freq) { if (ph.freq.min != null) freqVals.add(ph.freq.min); if (ph.freq.max != null) freqVals.add(ph.freq.max); }
      }
    }
    out.freq_distinct_ghz = [...freqVals].sort((a, b) => a - b).map((v) => +(v / 1e9).toFixed(3));
    out.freq_static = out.freq_distinct_ghz.length <= 1;
    const flags = [];
    for (const r of rs) {
      if (r.decode.socMax.max != null && r.decode.socMax.max >= 80) flags.push(`r${r.round}: SoC peak ${r.decode.socMax.max}C >= 80C`);
      if (r.freq_drop_pct != null && r.freq_drop_pct >= 5) flags.push(`r${r.round}: freq drop ${r.freq_drop_pct}% >= 5%`);
      if (r.decay_pct != null && r.decay_pct >= 10) flags.push(`r${r.round}: in-run decay ${r.decay_pct}% >= 10%`);
    }
    out.throttling_flags = flags;
    const peak = rs.length ? Math.max(...rs.map((r) => r.decode.socMax.max ?? 0)) : null;
    out.verdict = !rs.length ? 'NO USABLE ROUNDS' : flags.length
      ? `THROTTLING OBSERVED: ${flags.join('; ')}`
      : `NOT clock/thermal bound: 0 decay >=10%, 0 freq drop >=5%, SoC peak ${peak}C < 80C across ${rs.length} rounds; decode is compute/memory bound`;
    log(out.verdict);

    // final state check (nothing was changed; just confirm we left it healthy)
    out.final_state = (await health()) && (await modelId()) === APR_MODEL
      ? 'APR production running, untouched' : 'FINAL STATE CHECK FAILED';
    log(`final: ${out.final_state}`);
    save();
    console.log('\n================ LEVER 3 CLOCK/THERMAL PROBE ================');
    for (const r of rs) {
      console.log(`round ${r.round}: ttft ${r.ttft_ms} ms | ${r.tokens} tok | ${r.decode_toks_s} tok/s | decay ${r.decay_pct}% | socMax ${r.decode.socMax.max}C (rise ${r.soc_rise_c}C) | freq drop ${r.freq_drop_pct}% | fan ${r.decode.fan.max} | watts ${r.decode.watts.min}-${r.decode.watts.max}`);
    }
    console.log(`freq values seen (GHz): ${out.freq_distinct_ghz.join(', ')}${out.freq_static ? '  (STATIC metric)' : ''}`);
    console.log(`VERDICT: ${out.verdict}`);
    log('saved bench/clock-thermal-probe.json');
  } catch (e) {
    out.fatal = e.message;
    console.error('FATAL', e.message);
    save();
    process.exit(1);
  }
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
