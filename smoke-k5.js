'use strict';
// k5 post-deploy smoke: app.log errors, pool-free @ready, props, build id, chat inference.
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const enc = encodeURIComponent;
async function txt(p) {
  const r = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  return r.text();
}
(async () => {
  let fail = 0;
  const log = await txt('/data/PS5LM/app.log');
  if (log == null) { console.log('app.log: UNREADABLE'); fail++; }
  else {
    const bad = (log.match(/GGML_ASSERT|out of memory|ErrorOutOfDeviceMemory|failed to create|bad_alloc|unknown argument|invalid argument/g) || []);
    console.log('app.log error patterns:', bad.length ? [...new Set(bad)].join(',') : 'none');
    const fm = log.match(/pool free ([\d.]+) GiB/);
    console.log('pool free @ready:', fm ? fm[1] + ' GiB' : '(not found)');
    if (fm && parseFloat(fm[1]) < 0.75) { console.log('  WARN: pool free < 0.75 GiB'); fail++; }
    const vm = log.match(/version [\d.]+/);
    console.log('app version line:', vm ? vm[0] : '(none)');
  }
  try {
    const p = await (await fetch(`${API}/props`, { signal: AbortSignal.timeout(10000) })).json();
    console.log('props: model=', p.model_path, '| build=', p.build_info);
    if (!/d2bceda3d/.test(String(p.build_info))) { console.log('  WARN: build_info not d2bceda3d'); }
  } catch (e) { console.log('props ERR:', e.message.slice(0, 60)); fail++; }
  // chat smoke
  try {
    const t0 = Date.now();
    const r = await fetch(`${API}/v1/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'Reply with exactly: ready' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
      signal: AbortSignal.timeout(120000),
    });
    const j = await r.json();
    const c = j.choices && j.choices[0] ? String(j.choices[0].message.content || '').trim() : null;
    const ms = Date.now() - t0;
    console.log(`smoke chat (${ms} ms): "${c}"`);
    if (!/ready/i.test(String(c))) { console.log('  WARN: smoke did not return ready'); fail++; }
    const t = j.timings || {};
    console.log('  timings: prompt_n=', t.prompt_n, 'predicted_n=', t.predicted_n, 'predicted_per_second=', t.predicted_per_second);
  } catch (e) { console.log('smoke ERR:', e.message.slice(0, 80)); fail++; }
  console.log(fail === 0 ? '=== SMOKE PASS ===' : `=== SMOKE: ${fail} issue(s) ===`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });