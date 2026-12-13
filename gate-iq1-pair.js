// gate-iq1-pair.js -- paired UD-IQ2_XXS vs the two 1-bit rungs, one session.
// Arm A: PPSA99581 production (moe-cache 7168), fresh restart.
// Arm B: PPSA99585 candidate UD-IQ1_S (moe-cache 7168), switch.
// Arm C: PPSA99586 candidate UD-IQ1_M (moe-cache 7168), switch.
// Same seed as the apr-huihui-01/02 pairs and apr-iq3-01 (3662892709) so
// prefill matches and the ladder stays consistent. (The IQ4 gate script
// targeted the same seed; apr-iq4-01 was deferred and never run.)
// Sequence mirrors gate-iq4-pair.js / console.mjs runModel's paired path:
// boot checks, cold TTFT, measure (battery + fresh/warm screens),
// post-measure wave-fallback check, refusal probe; production restored warm.
// Evidence: bench/apr-iq1-01.json. Run from the repo root.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cold, measure, preflight } from './ops/apr-ppr/model-gate.mjs';
import { activate, activeTitle, aprRuns } from './ops/apr-ppr/prod.mjs';
import { probe } from './bench/refusal-probe.mjs';

const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, api = `http://${host}:8081/`;
const root = '/data/PS5LM';
const enc = encodeURIComponent;
const LABEL = 'apr-iq1-01';
const SEED = 3662892709;
const IQ2 = 'PPSA99581', IQ1S = 'PPSA99585', IQ1M = 'PPSA99586';
const IQ2_SHARDS = 'deploy-162/apr-model-02/shards.json';
const IQ1S_SHARDS = 'apr-model-06/shards.json';
const IQ1M_SHARDS = 'apr-model-07/shards.json';
const MODELS = {
  [IQ2]: '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf',
  [IQ1S]: '/app0/models/Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf',
  [IQ1M]: '/app0/models/Qwen4-35B-A3B-UD-IQ1_M-00001-of-00002.gguf',
};
const sha = data => createHash('sha256').update(data).digest('hex');

async function request(url, opts = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...opts });
  const body = await r.text();
  if (!r.ok) throw Object.assign(Error(`${url} ${r.status}: ${body.slice(0, 240)}`), { status: r.status });
  return body;
}
const get = async route => JSON.parse(await request(mgr + route));
const list = async p => (await get('list?path=' + enc(p))).entries;
// Long logs exceed the manager's /api/text limit; /fs serves the whole file.
const logText = name => request(`http://${host}:8888/fs?path=${enc(`${root}/${name}`)}`);
const configHashes = async () => Object.fromEntries(await Promise.all(
  ['env.txt', 'settings.json', 'app-args.txt', 'model.txt']
    .map(async f => [f, sha(await request(`http://${host}:8888/fs?path=${enc(`${root}/${f}`)}`))])));

// Fresh-boot checks shared by all arms, mirroring console.mjs runModel.
// previousEngineTime is captured BEFORE the arm's boot so the mtime check can
// prove the engine report was rewritten by this boot, not left stale.
async function armChecks(id, run, shardsFile, previousEngineTime) {
  const prefix = `apr-${run}`;
  const engine = await request(mgr + `text?path=${enc(`${root}/${prefix}-engine.txt`)}`);
  assert.match(engine, /VERDICT: ACTIVE \(2\/2 files/, `${id}: engine not ACTIVE`);
  for (const { file, size } of JSON.parse(fs.readFileSync(shardsFile)))
    assert.ok(engine.split('\n').some(l => l.includes(`RESOLVED '/app0/models/${file}'`) &&
      l.endsWith(`size=${size}`)), `Unresolved shard ${file}`);
  // Pool reading: poll briefly and require it postdates the newest env lines,
  // so a stale reading from the previous session can never pass the floor.
  let lines, poolIdx, lastEnv;
  for (let attempt = 0;; attempt++) {
    lines = (await logText('apr-app.log')).split('\n');
    lastEnv = lines.findLastIndex(l => l.includes('ps5lm-app: env '));
    poolIdx = lines.findLastIndex(l => l.includes('memory when ready:'));
    if (lastEnv >= 0 && poolIdx > lastEnv) break;
    assert.ok(attempt < 10, 'Missing memory reading for the latest boot');
    await new Promise(r => setTimeout(r, 1000));
  }
  const pool = lines[poolIdx].match(/pool free ([\d.]+) GiB/);
  assert.ok(pool, 'Malformed memory reading');
  const poolFreeGiB = Number(pool[1]);
  assert.ok(poolFreeGiB >= 0.75, `Insufficient pool headroom: ${poolFreeGiB} GiB`);
  const env = lines.filter(l => l.includes('ps5lm-app: env ')).slice(-12);
  for (const setting of ['LLAMA_COMPACT_KPOOL=1', 'LLAMA_PREAD_THREADS=4', 'LLAMA_MOE_SPAN_GAP=1'])
    assert.ok(env.some(l => l.endsWith(setting)), `Missing baseline flag ${setting}`);
  const mtime = (await list(root)).find(e => e.name === `${prefix}-engine.txt`)?.mtime ?? 0;
  assert.ok(mtime > previousEngineTime, 'Stale engine report');
  assert.match(await request(api + 'metrics'), /^llamacpp:prompt_tokens_total 0$/m,
    `${id}: requests served before the cold sample`);
  return { engine, poolFreeGiB, env, engineTime: mtime };
}

async function runArm(key, id, run, shardsFile, label, previousEngineTime) {
  const evidence = { title: id, run, label };
  results.arms[key] = evidence; // Attach early so intermediate saves persist.
  Object.assign(evidence, await armChecks(id, run, shardsFile, previousEngineTime));
  // llama-server may complete the first wave during its own BOS warmup.
  evidence.firstWaveDuringWarmup = /^wave rc=0 /m.test(evidence.engine);
  save();
  evidence.cold = await cold(api);
  evidence.engine = await request(mgr + `text?path=${enc(`${root}/apr-${run}-engine.txt`)}`);
  save();
  assert.match(evidence.engine, /^wave rc=0 /m, 'No successful synchronous APR wave');
  measure(label, evidence, save, Date.now() + 600000, SEED);
  evidence.engine = await request(mgr + `text?path=${enc(`${root}/apr-${run}-engine.txt`)}`);
  const raw = await logText('apr-llama.log');
  evidence.aprStats = raw.split('\n').filter(l => /apr-cumul:|PS5 APR .*failed/i.test(l)).slice(-5);
  save();
  assert.doesNotMatch(evidence.engine, /^wave rc=(?!0 )/m, 'APR wave fell back');
  assert.ok(!/PS5 APR .*failed/i.test(raw), 'APR errors in server log');
  assert.equal(await activeTitle(), id, `${id}: sandbox changed during the arm`);
  evidence.responses = await probe(api, Date.now() + 120000);
  assert.equal(await activeTitle(), id);
  save();
  return evidence;
}

const results = { label: LABEL, started: new Date().toISOString(), seed: SEED, host, arms: {},
  seedProvenance: 'same seed as bench/apr-huihui-01.json / apr-huihui-02.json / apr-iq3-01.json' };
const save = () => fs.writeFileSync(`bench/${LABEL}.json`, JSON.stringify(results, null, 2) + '\n');

preflight(`${LABEL}-iq2`);
preflight(`${LABEL}-iq1s`);
preflight(`${LABEL}-iq1m`);
assert.equal(await activeTitle(), IQ2, 'Campaign must start on production PPSA99581');
const configBefore = await configHashes();
results.configBefore = configBefore;
save();
const engineTime = async run =>
  (await list(root)).find(e => e.name === `apr-${run}-engine.txt`)?.mtime ?? 0;
try {
  // Arm A: fresh cold restart of the production IQ2 title, no warmup.
  const prevA = await engineTime(aprRuns[IQ2]);
  await activate(IQ2, { restart: true, warm: false });
  await runArm('iq2', IQ2, aprRuns[IQ2], IQ2_SHARDS, `${LABEL}-iq2`, prevA);
  // Arm B: switch to the UD-IQ1_S candidate.
  const prevB = await engineTime(aprRuns[IQ1S]);
  await activate(IQ1S, { warm: false });
  await runArm('iq1s', IQ1S, aprRuns[IQ1S], IQ1S_SHARDS, `${LABEL}-iq1s`, prevB);
  // Arm C: switch to the UD-IQ1_M candidate.
  const prevC = await engineTime(aprRuns[IQ1M]);
  await activate(IQ1M, { warm: false });
  await runArm('iq1m', IQ1M, aprRuns[IQ1M], IQ1M_SHARDS, `${LABEL}-iq1m`, prevC);
} catch (e) {
  results.error = e.message;
  throw e;
} finally {
  save();
  results.restoreWarmup = await activate(IQ2, { warm: true });
  results.configAfter = await configHashes();
  assert.deepEqual(results.configAfter, configBefore, 'Shared /data config drifted');
  results.restored = await activeTitle();
  assert.equal(results.restored, IQ2);
  assert.match(await request(mgr + `text?path=${enc(`${root}/apr-${aprRuns[IQ2]}-engine.txt`)}`),
    /VERDICT: ACTIVE \(2\/2 files/);
  // Paired comparison: each candidate vs the incumbent on the four rates + TTFT.
  const a = results.arms.iq2?.results;
  if (a) {
    const rates = ['prefill', 'cold', 'hot', 'warm'];
    const table = { iq2: a };
    const comparison = {};
    for (const key of ['iq1s', 'iq1m']) {
      const b = results.arms[key]?.results;
      if (!b) continue;
      table[key] = b;
      comparison[key] = Object.fromEntries([...rates, 'ttft'].map(k =>
        [k, { iq2: a[k], [key]: b[k], pct: +((b[k] / a[k] - 1) * 100).toFixed(2) }]));
    }
    console.table(table);
    results.comparison = comparison;
  }
  results.poolFreeGiB = Object.fromEntries(Object.entries(results.arms)
    .map(([k, v]) => [k, v?.poolFreeGiB]));
  results.finished = new Date().toISOString();
  save();
  console.log(a ? 'Campaign complete. bench/' + LABEL + '.json'
    : 'Campaign ended with an error; partial evidence in bench/' + LABEL + '.json');
}
