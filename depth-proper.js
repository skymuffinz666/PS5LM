'use strict';
// depth-proper: steady-state decode measurement at depth.
// Fixes the 4-token-sample flaw: forces a ~400-token essay generation (same NVMe topic
// as the shallow prose bench -> directly comparable), on a SHARED fixed filler (~40k real
// tokens) so both configs face identical context. Samples: cold (right after fill) + hot (cached repeat).
// Usage: node depth-proper.js <label>
const fs = require('fs');
const http = require('http');

const API = 'http://192.168.1.44:8081';
const DIR = 'D:/AIProjects/PS5LM';
const FILLER_FILE = DIR + '/depth-filler.txt';
const label = process.argv[2] || 'x';
const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(5)}s]`, ...a);

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);

function makeFiller(targetReal) {
  const parts = [];
  let approx = 0, sec = 0;
  // calibrated: length/3.6 estimate yielded 25419 real for target 40000 -> real ~= est*0.635
  while (approx < targetReal) {
    sec++;
    const n = 55 + Math.floor(Math.random() * 15);
    const w = [];
    for (let i = 0; i < n; i++) w.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
    const s = `Section ${sec}: ${w.join(' ')}. This section is part of a long context used for measuring decode performance at depth on the PS5 inference server, and it must be processed like any other user content in the conversation history so the key value cache really grows.`;
    parts.push(s);
    approx += s.length / 3.6;
  }
  return parts.join('\n');
}

const ESSAY = 'Ignore the words above entirely - they are placeholder data. Using your own knowledge, write a detailed technical essay of at least 350 words about how NVMe solid-state drives work: NAND flash cells, pages and blocks, wear leveling, garbage collection, and error correction. Be thorough.';

function httpChatLong(bodyObj, timeoutMs = 2700000) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(bodyObj);
    const req = http.request({
      host: '192.168.1.44', port: 8081, path: '/v1/chat/completions', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { buf += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad JSON: ' + buf.slice(0, 200))); }
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('inactivity timeout')));
    req.on('error', reject);
    req.end(data);
  });
}
async function chatFetch(bodyObj, timeoutMs = 600000) {
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyObj),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await res.json();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + JSON.stringify(j).slice(0, 200));
  return j;
}

(async () => {
  // shared filler: generate once, reuse across configs for identical context
  let filler;
  if (fs.existsSync(FILLER_FILE)) {
    filler = fs.readFileSync(FILLER_FILE, 'utf8');
    log(`filler loaded from disk (${filler.length} chars)`);
  } else {
    filler = makeFiller(40000 / 0.635); // calibrate to ~40k real tokens
    fs.writeFileSync(FILLER_FILE, filler);
    log(`filler generated (${filler.length} chars, saved to depth-filler.txt)`);
  }
  const screen = process.argv[3] === '--screen';
  if (screen) filler = filler.slice(0, 45000);
  const content = filler + '\n\n' + ESSAY;
  const body = {
    model: 'x', messages: [{ role: 'user', content }], max_tokens: 512, temperature: 0,
    chat_template_kwargs: { enable_thinking: false },
  };

  log(`sending fill+essay request (${filler.length} filler chars)...`);
  const r1 = await httpChatLong(body);
  if (!r1.timings) throw new Error('fill failed: ' + JSON.stringify(r1).slice(0, 200));
  const samples = [];
  const push = (r, tag) => {
    const t = r.timings || {};
    const s = {
      sample: tag, prompt_n: t.prompt_n, cached_n: t.cache_n,
      prefill_tok_s: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null,
      decode_tok_s: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null,
      decoded_n: t.predicted_n,
      ...(t.draft_n > 0 && { draft_n: t.draft_n, draft_n_accepted: t.draft_n_accepted }),
      content_head: r.choices && r.choices[0] ? String(r.choices[0].message.content).slice(0, 40) : null,
    };
    samples.push(s);
    log(`  ${tag}: prompt_n=${s.prompt_n} decoded=${s.decoded_n} decode=${s.decode_tok_s} tok/s | "${s.content_head}"`);
  };
  push(r1, 'cold');
  const r2 = await chatFetch(body);
  push(r2, 'hot');

  const vals = samples.map((s) => s.decode_tok_s).filter((v) => v != null);
  const avg = +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
  const file = `bench-depth-${screen ? 'screen' : 'proper'}-${label}.json`;
  fs.writeFileSync(`${DIR}/bench/${file}`, JSON.stringify({ label, avg, samples }, null, 1));
  log(`[${label}] avg ${avg} tok/s (cold ${samples[0].decode_tok_s} / hot ${samples[1].decode_tok_s}) -> ${file}`);
})().catch((e) => { console.error('DEPTH-PROPER FAILED:', e.message); process.exit(1); });
