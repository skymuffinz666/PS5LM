// Same request and phase order as gate-k6c-g1-full.js, with no deploy side effects.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

const words = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(' ');
const prefix = Array.from({ length: 4000 }, (_, i) => words[(i * 7919) % words.length]).join(' ');
const body = JSON.stringify({ model: 'x', messages: [
  { role: 'system', content: 'You are a helpful coding agent. ' + prefix },
  { role: 'user', content: 'Reply with exactly one word: ready.' }
], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false }, stream: true });

export async function cold(api) {
  const start = performance.now();
  const r = await fetch(api + 'v1/chat/completions', { method: 'POST', body,
    headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(75000) });
  assert.equal(r.status, 200);
  let buf = '', ttft, timings, reply = '';
  for await (const text of r.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buf + text).split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
      const j = JSON.parse(line.slice(5));
      const delta = j.choices?.[0]?.delta?.content;
      if (delta) {
        ttft ??= Math.round(performance.now() - start);
        reply += delta;
      }
      if (j.timings) timings = j.timings;
    }
  }
  console.log('First token:', ttft, 'ms', timings?.prompt_n, 'prompt tokens', reply);
  assert.ok(ttft > 0 && timings?.prompt_n === 4043 && timings.cache_n === 0, 'Expected the fixed cold prompt');
  return { ttft, timings, reply };
}

export function preflight(label) {
  assert.match(label, /^apr-[a-z0-9-]+$/);
  for (const file of ['battery-159.js', 'depth-proper.js', 'depth-filler.txt',
    'test-391.json', 'test-toolcall.json', 'test-vision-request.json']) fs.accessSync(file);
  for (const file of [label, `battery-159-${label}`, `bench-depth-screen-${label}`, `bench-depth-screen-${label}-warm`])
    assert.ok(!fs.existsSync(`bench/${file}.json`), 'Use a fresh label');
}

export function measure(label, evidence, save, deadline, seed) {
  function phase(script, args, result) {
    const remaining = deadline - Date.now();
    assert.ok(remaining > 5000, 'Benchmark budget consumed');
    const env = seed == null ? process.env : { ...process.env, PS5LM_PREFILL_SEED: String(seed) };
    const r = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', timeout: remaining, env });
    if (r.error) throw r.error;
    assert.equal(r.status, 0, script);
    return JSON.parse(fs.readFileSync(`bench/${result}.json`));
  }
  evidence.battery = phase('battery-159.js', [label, 'reg,prefill'], `battery-159-${label}`);
  save();
  assert.equal(evidence.battery.n_ctx, 69632);
  assert.equal(evidence.battery.reg?.status, 'passed', 'Correctness gate failed');
  if (seed != null) {
    assert.equal(evidence.battery.prefill_seed, seed);
    assert.equal(evidence.battery.prefill.cached_n, 0);
    assert.ok(evidence.battery.prefill.prefill_n >= 2500 && evidence.battery.prefill.prefill_tok_s > 0);
    assert.match(evidence.battery.reg.vision, /red.*green/i);
  }
  for (const tag of ['fresh', 'warm']) {
    const name = tag === 'fresh' ? label : label + '-warm';
    const screen = phase('depth-proper.js', [name, '--screen'], `bench-depth-screen-${name}`);
    evidence[tag] = screen;
    save();
    assert.ok(screen.samples.length === 2 && screen.samples.every(s => s.decoded_n === 512 && s.decode_tok_s > 0));
    assert.ok(tag === 'fresh' ? screen.samples[0].prompt_n > 7800 : screen.samples[0].cached_n > 7800);
  }
  const current = { prefill: evidence.battery.prefill.prefill_tok_s,
    cold: evidence.fresh.samples[0].decode_tok_s, hot: evidence.fresh.samples[1].decode_tok_s,
    warm: evidence.warm.avg, ttft: evidence.cold.ttft };
  evidence.results = current;
  if (seed != null) return; // Paired APR runs compare directly, not against G1.
  const baseline = { prefill: 89.2, cold: 26.8, hot: 31.5, warm: 35.5, ttft: 15685 };
  console.table({ baseline, current });
  evidence.baseline = baseline;
  const rates = ['prefill', 'cold', 'hot', 'warm'];
  return rates.every(key => current[key] >= baseline[key]) && current.ttft <= baseline.ttft &&
    rates.some(key => current[key] > baseline[key]);
}
