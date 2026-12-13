'use strict';
// battery-159: full gate battery for the #159 retest (baseline vs post-deploy).
// Phases: reg (391/toolcall/vision) -> depth (depth-proper cold+hot) -> b159 (bench-159 A/B/C)
//         -> prefill (2.5k cache-busted probe) -> metrics dump.
// Usage: node battery-159.js <label> [phases]   e.g. node battery-159.js r159-base reg,depth,b159,prefill
// Writes bench/battery-159-<label>.json; child scripts write their own bench/*.json.
const fs = require('fs');
const { spawnSync } = require('child_process');

const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const label = process.argv[2] || 'x';
const phases = (process.argv[3] || 'reg,depth,b159,prefill').split(',').map((s) => s.trim()).filter(Boolean);

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);

async function chatRaw(bodyObj, timeoutMs = 300000) {
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyObj), signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + JSON.stringify(j).slice(0, 200));
  return j;
}
const contentOf = (j) => (j.choices && j.choices[0] ? String(j.choices[0].message.content || '').trim() : null);
const chatSimple = (content, maxTokens) => chatRaw({
  model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0,
  chat_template_kwargs: { enable_thinking: false },
}, 600000);

async function metricsDump() {
  const t = await (await fetch(`${API}/metrics`, { signal: AbortSignal.timeout(15000) })).text();
  const m = {};
  for (const line of t.split('\n')) {
    const mt = line.match(/^llamacpp:(\S+)\s+(\S+)/);
    if (mt) m[mt[1]] = parseFloat(mt[2]);
  }
  return m;
}

async function phaseReg(out) {
  log('=== PHASE reg: regression battery (391 / toolcall / vision) ===');
  const reg = {};
  try {
    const r391 = await chatRaw(JSON.parse(fs.readFileSync(DIR + '/test-391.json', 'utf8')));
    reg.c391 = contentOf(r391);
    const rt = await chatRaw(JSON.parse(fs.readFileSync(DIR + '/test-toolcall.json', 'utf8')));
    reg.tools = rt.choices && rt.choices[0] && rt.choices[0].message.tool_calls
      ? rt.choices[0].message.tool_calls.map((c) => c.function.name).join(',')
      : null;
    const rv = await chatRaw(JSON.parse(fs.readFileSync(DIR + '/test-vision-request.json', 'utf8')));
    reg.vision = contentOf(rv);
    reg.status = (reg.c391 === '391' && reg.tools === 'get_weather' && /red/i.test(String(reg.vision))) ? 'passed' : 'CHECK-MANUALLY';
  } catch (e) { reg.status = 'failed'; reg.note = e.message.slice(0, 200); }
  log(`  reg: 391=${reg.c391} tools=${reg.tools} vision="${String(reg.vision).slice(0, 30)}" -> ${reg.status}`);
  out.reg = reg;
}

function runChild(script, args, timeoutMin, phaseName, out) {
  log(`=== PHASE ${phaseName}: ${script} ${args.join(' ')} (up to ${timeoutMin} min) ===`);
  const r = spawnSync('node', [DIR + '/' + script, ...args], {
    cwd: DIR, stdio: 'inherit', timeout: timeoutMin * 60 * 1000, encoding: 'utf8',
  });
  if (r.error) { log(`  ${phaseName} SPAWN ERROR: ${r.error.message}`); out[phaseName] = { status: 'spawn-error', note: r.error.message }; return; }
  if (r.status !== 0) { log(`  ${phaseName} FAILED exit=${r.status} signal=${r.signal}`); out[phaseName] = { status: 'failed', exit: r.status }; return; }
  out[phaseName] = { status: 'done' };
}

async function phasePrefill(out) {
  log('=== PHASE prefill: 2.5k cache-busted probe ===');
  // For paired fresh-boot comparisons give both arms the same prompt.
  // The usual single-title probe still randomizes to avoid a cached prefix.
  let random = Math.random;
  if (process.env.PS5LM_PREFILL_SEED) {
    let seed = Number(process.env.PS5LM_PREFILL_SEED);
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Invalid prefill seed');
    out.prefill_seed = seed;
    random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  }
  const words = [];
  for (let i = 0; i < 2500; i++) words.push(WORDS[Math.floor(random() * WORDS.length)]);
  const content = words.join(' ') + '\n\nReply with exactly one word: ready.';
  await sleep(1500);
  const j = await chatSimple(content, 8);
  const t = j.timings || {};
  out.prefill = {
    prefill_tok_s: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null,
    prefill_n: t.prompt_n,
    cached_n: t.cache_n,
    small_decode_tok_s: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null,
  };
  log(`  prefill: n=${out.prefill.prefill_n} @ ${out.prefill.prefill_tok_s} tok/s | small-decode ${out.prefill.small_decode_tok_s} tok/s`);
}

(async () => {
  log(`battery-159 label=${label} phases=${phases.join(',')}`);
  const out = { label, started_utc: new Date().toISOString(), phases };

  // sanity: server up + props
  const h = await fetch(`${API}/health`, { signal: AbortSignal.timeout(10000) });
  if (!h.ok) throw new Error('server not healthy: HTTP ' + h.status);
  const props = await (await fetch(`${API}/props`, { signal: AbortSignal.timeout(15000) })).json();
  out.n_ctx = props.default_generation_settings ? props.default_generation_settings.n_ctx : (props.n_ctx || null);
  out.build_info = props.build_info || null;
  log(`server healthy, n_ctx=${out.n_ctx}, build=${out.build_info}`);

  for (const p of phases) {
    if (p === 'reg') await phaseReg(out);
    else if (p === 'depth') runChild('depth-proper.js', [label], 40, 'depth', out);
    else if (p === 'b159') runChild('bench-159.js', [label, 'full'], 25, 'b159', out);
    else if (p === 'prefill') await phasePrefill(out);
    else log('unknown phase skipped:', p);
  }

  try { out.metrics = await metricsDump(); } catch (e) { out.metrics = { error: e.message }; }
  out.finished_utc = new Date().toISOString();
  fs.writeFileSync(`${DIR}/bench/battery-159-${label}.json`, JSON.stringify(out, null, 1));
  log(`battery done -> bench/battery-159-${label}.json`);

  // summary line pulling child JSONs if present
  for (const [f, name] of [[`bench/bench-depth-proper-${label}.json`, 'depth'], [`bench/bench-159-${label}.json`, 'b159']]) {
    try {
      const j = JSON.parse(fs.readFileSync(DIR + '/' + f, 'utf8'));
      if (name === 'depth') log(`SUMMARY depth: avg ${j.avg} tok/s (cold ${j.samples[0].decode_tok_s} / hot ${j.samples[1].decode_tok_s})`);
      if (name === 'b159') log(`SUMMARY b159: A ttft=${j.A ? j.A.ttft_ms : '-'}ms B ttft=${j.B.ttft_ms}ms cached=${j.B.cached_n} C ttft=${j.C ? j.C.ttft_ms : '-'}ms`);
    } catch { /* child may not have written */ }
  }
})().catch((e) => { console.error('BATTERY FAILED:', e.message); process.exit(1); });
