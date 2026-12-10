'use strict';
// Depth bench: measures decode tok/s at deep context (~N tokens of fresh prefix).
// Request 1 fills the prefix (slow, uncached) and samples depth decode;
// requests 2-3 reuse the cached prefix (fast) for repeat depth samples.
// Usage: node depth-bench.js <label> [targetTokens]
const fs = require('fs');
const API = 'http://192.168.1.44:8081';
const label = process.argv[2] || 'depth';
const TARGET = parseInt(process.argv[3] || '40000', 10);

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust truth try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);

function makeFiller() {
  const parts = [];
  let approx = 0, sec = 0;
  while (approx < TARGET) {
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

const QUESTION = '\n\nQuestion: what is 17*23? Answer with only the number.';

async function chat(content, maxTokens, timeoutMs) {
  const t0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content }], max_tokens: maxTokens, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await res.json();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + JSON.stringify(j).slice(0, 200));
  return { j, wall: Date.now() - t0 };
}

(async () => {
  const filler = makeFiller();
  const content = filler + QUESTION;
  console.log(`[${label}] filler ~${TARGET} tokens requested; sending fill request (this takes minutes)...`);
  const r1 = await chat(content, 64, 2400000);
  const samples = [];
  const push = (r, i) => {
    const t = r.j.timings || {};
    samples.push({
      sample: i, wall_s: +(r.wall / 1000).toFixed(1),
      prompt_n: t.prompt_n, prefill_tok_s: t.prompt_per_second ? +t.prompt_per_second.toFixed(1) : null,
      decode_tok_s: t.predicted_per_second ? +t.predicted_per_second.toFixed(1) : null,
      content: r.j.choices && r.j.choices[0] ? String(r.j.choices[0].message.content).slice(0, 20) : null,
    });
    console.log(JSON.stringify(samples[samples.length - 1]));
  };
  push(r1, 'fill');
  for (let i = 2; i <= 3; i++) {
    const r = await chat(content, 64, 600000);
    push(r, 'cached-' + i);
  }
  fs.writeFileSync(`D:/AIProjects/PS5LM/bench/bench-depth-${label}.json`, JSON.stringify(samples, null, 1));
  console.log(`[${label}] done -> bench-depth-${label}.json`);
})().catch((e) => { console.error('DEPTH BENCH FAILED:', e.message); process.exit(1); });
