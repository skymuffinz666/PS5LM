'use strict';
// Ground-truth probe: live args, env, full memory line, APR log lines, clock APIs.
const MGR = 'http://192.168.1.44:8888';
const enc = encodeURIComponent;
async function txt(p) {
  const r = await fetch(`${MGR}/api/text?path=${enc(p)}`, { signal: AbortSignal.timeout(20000) });
  return r.ok ? r.text() : null;
}
(async () => {
  console.log('=== app-args.txt ===');
  const args = await txt('/data/PS5LM/app-args.txt');
  console.log(args ? args.trim() : '(unreadable)');
  console.log('=== env.txt ===');
  const env = await txt('/data/PS5LM/env.txt');
  console.log(JSON.stringify(env));
  console.log('=== app.log: memory line + APR lines + n_threads ===');
  const log = await txt('/data/PS5LM/app.log');
  if (log) {
    const lines = log.split('\n');
    console.log('app.log lines:', lines.length);
    for (const l of lines) {
      if (/pool free|memory .*: pool|APR|apr_|n_threads|affinity|moe-stream|moe-cache|load_tensors|left on disk|stream/i.test(l)) {
        console.log('  ' + l.slice(0, 220));
      }
    }
  } else console.log('(app.log unreadable)');
  console.log('=== llama.log tail probe (if readable) ===');
  const ll = await txt('/data/PS5LM/llama.log');
  if (ll == null) console.log('(llama.log unreadable/too large)');
  else {
    const lines = ll.split('\n');
    console.log('llama.log lines:', lines.length);
    const hits = lines.filter((l) => /APR|apr|moe|n_threads|affinity|memory/i.test(l));
    console.log(hits.slice(-25).map((l) => '  ' + l.slice(0, 200)).join('\n') || '(no hits)');
  }
})().catch((e) => { console.error('FATAL:', e.message); process.exit(1); });
