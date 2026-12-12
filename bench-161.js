// bench-161.js — #161 QSA NVMe KV battery measurement, per arm.
// Usage: node bench-161.js arm<N> <role>   (invoked by bench-161-arm<N>.sh)
//
// MANDATORY: --sys-cache-mib -1 (save OFF) lives in the args variant
// qwen4-app-args.161-arm<N>.txt. The #159 anchor-save crash
// (GGML_ASSERT tensor->data!=NULL @ ggml-backend.cpp:572, deterministic 378.0 MiB)
// PERSISTS in the #161 build — the engine patch does not touch
// llama_memory_hybrid_idx::state_write (:534). Save is OFF for every arm; an arm run
// with save ON would crash at 378 MiB (known #159 crash, not a #161 failure).
// See upstream-watch.md "W2 amendment (Bob)".
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = 'http://192.168.1.44:8081';
const arm  = process.argv[2] || 'arm0';
const role = process.argv[3] || '';
const t0 = Date.now();

function run(script, args) {
  return execFileSync('node', [path.join(__dirname, script), ...(args || [])],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60 * 1000 });
}
async function metrics() {
  // /metrics returns Prometheus text, NOT JSON — r.json() threw
  // "Unexpected token '#', \"# HELP lla\"...". Parse the text format instead and
  // surface the gate-relevant lines (G-E: LRU hit >= 70%, crc_err=0; G-B: pool-free).
  try {
    const r = await fetch(BASE + '/metrics');
    const t = await r.text();
    // While the model loads the endpoint answers 503 with a JSON error body, not metrics.
    if (!r.ok || t.trimStart().startsWith('{')) return { error: 'unavailable: ' + t.trim().slice(0, 200) };
    const raw = [];
    const parsed = {};
    for (const line of t.split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const m = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*(?:\{[^}]*\})?)\s+(\S+)/);
      if (!m) continue;
      raw.push(line);
      parsed[m[1]] = m[2];
    }
    const pick = (re) => raw.filter((l) => re.test(l));
    return {
      error: null,
      metric_count: raw.length,
      lru: pick(/lru|hit_rate|hits/i),
      crc: pick(/crc/i),
      pool: pick(/pool|free|mem/i),
      parsed,
    };
  } catch (e) { return { error: String(e) }; }
}

(async () => {
  const out = {
    arm, role, ts: new Date().toISOString(),
    build: 'deploy-161/eboot.bin (d0889651296677f1b269262a4687df4404b3eb66998ba8724c22933a174d1498)',
    sys_cache: 'OFF (--sys-cache-mib -1)',
  };
  console.log('=== ' + arm + ' (' + role + ') ===');

  // Regression gate: depth-proper cold + hot.
  out.depth_cold = run('depth-proper.js', ['cold']);
  out.depth_hot  = run('depth-proper.js', ['hot']);

  // Agent-turn TTFT.
  out.agent_turn = run('agent-turn.js', []);

  // Pool-free at rest (gate G-B: pool_free_bytes >= 0.75 GiB).
  out.metrics = await metrics();

  fs.mkdirSync(path.join(__dirname, 'bench'), { recursive: true });
  const p = path.join(__dirname, 'bench', 'battery-161-' + arm + '.json');
  fs.writeFileSync(p, JSON.stringify(out, null, 2));
  console.log('wrote ' + p + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
})().catch(e => { console.error(e); process.exit(1); });