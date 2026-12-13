// gate-iq4-pair.js -- paired UD-IQ2_XXS vs UD-IQ4_XS quant gate, one session.
// Arm A: PPSA99581 production (moe-cache 7168), fresh restart.
// Arm B: PPSA99583 candidate (moe-cache 6656 fit trim), switch.
// Same seed as the apr-huihui-01/02 pairs and apr-iq3-01 (3662892709) so
// prefill matches and the IQ2 -> IQ3 -> IQ4 ladder is consistent.
// Sequence mirrors gate-iq3-pair.js / console.mjs runModel's paired path:
// boot checks, cold TTFT, measure (battery + fresh/warm screens),
// post-measure wave-fallback check, refusal probe, then production restored
// warm. Evidence: bench/apr-iq4-01.json. Run from the repo root.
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
const LABEL = 'apr-iq4-01';
const SEED = 3662892709;
const IQ2 = 'PPSA99581', IQ4 = 'PPSA99583';
const IQ2_SHARDS = 'deploy-162/apr-model-02/shards.json';
const IQ4_SHARDS = 'apr-model-04/shards.json';
const MODELS = {
  [IQ2]: '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf',
  [IQ4]: '/app0/models/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf',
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

// Fresh-boot checks shared by both arms, mirroring console.mjs runModel.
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
preflight(`${LABEL}-iq4`);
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
  // Arm B: switch to the IQ4 candidate.
  const prevB = await engineTime(aprRuns[IQ4]);
  await activate(IQ4, { warm: false });
  await runArm('iq4', IQ4, aprRuns[IQ4], IQ4_SHARDS, `${LABEL}-iq4`, prevB);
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
  // Paired comparison: candidate vs incumbent on the four rates + TTFT.
  const a = results.arms.iq2?.results, b = results.arms.iq4?.results;
  if (a && b) {
    const rates = ['prefill', 'cold', 'hot', 'warm'];
    console.table({ iq2: a, iq4: b });
    results.comparison = Object.fromEntries([...rates, 'ttft'].map(k =>
      [k, { iq2: a[k], iq4: b[k], pct: +((b[k] / a[k] - 1) * 100).toFixed(2) }]));
  }
  results.poolFreeGiB = { iq2: results.arms.iq2?.poolFreeGiB, iq4: results.arms.iq4?.poolFreeGiB };
  results.finished = new Date().toISOString();
  save();
  console.log(a && b ? 'Campaign complete. bench/' + LABEL + '.json'
    : 'Campaign ended with an error; partial evidence in bench/' + LABEL + '.json');
}
