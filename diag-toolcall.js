'use strict';
// Diagnose the k4 toolcall regression: run test-toolcall.json N times, dump full response.
const fs = require('fs');
const API = 'http://192.168.1.44:8081';
const body = fs.readFileSync('D:/AIProjects/PS5LM/test-toolcall.json', 'utf8');
const N = parseInt(process.argv[2] || '3', 10);

(async () => {
  for (let i = 0; i < N; i++) {
    const t0 = Date.now();
    let j;
    try {
      const res = await fetch(`${API}/v1/chat/completions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body, signal: AbortSignal.timeout(120000),
      });
      j = await res.json();
    } catch (e) { console.log(`run${i}: ERROR ${e.message}`); continue; }
    const c = j.choices && j.choices[0] ? j.choices[0] : {};
    const msg = c.message || {};
    const tc = msg.tool_calls ? msg.tool_calls.map((x) => x.function.name + '(' + (x.function.arguments || '') + ')').join(',') : null;
    console.log(`run${i} [${Date.now() - t0}ms]: finish=${c.finish_reason} tool_calls=${JSON.stringify(tc)} content=${JSON.stringify(String(msg.content || '').slice(0, 80))} reasoning=${JSON.stringify(String(msg.reasoning_content || msg.reasoning || '').slice(0, 60))}`);
    if (j.timings) console.log(`        timings: prompt_n=${j.timings.prompt_n} cached=${j.timings.cache_n} prompt_ms=${Math.round(j.timings.prompt_ms)} pred_n=${j.timings.predicted_n} pred_ms=${Math.round(j.timings.predicted_ms)}`);
  }
})();
