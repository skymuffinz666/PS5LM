// gate-iq2-spec.js -- IQ2_XXS spec-decode ladder, one session, four arms.
// Arm A: PPSA99581 production ngram-mod (moe-cache 7168), fresh restart.
// Arm B: PPSA99587 UD-IQ2_XXS self-MTP n-max 2 (moe-cache 6656).
// Arm C: PPSA99588 UD-IQ2_XXS self-MTP n-max 1 (moe-cache 6656).
// Arm D: PPSA99589 UD-IQ2_XXS DFlash2 Q8_0 drafter n-max 7 (moe-cache 6656,
//        drafter /data/PS5LM/models/dflash-Qwen4-35B-A3B-Q8_0.gguf).
// All four titles carry the same UD-IQ2_XXS shards and share one /v1/models
// ID; arms differ only in the packaged apr-args.txt (and D's -md reference).
// prod.mjs must be re-pinned (run + launcher hash + installed size) for each
// arm title before this gate runs it (ops/tmp-iq2-repin.mjs).
// Same seed as apr-huihui-01/02, apr-iq3-01 and apr-iq1-01 (3662892709) so
// prefill matches and the ladder stays consistent.
// Evidence: bench/apr-iq2-spec-01.json. Run from the repo root.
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
const LABEL = 'apr-iq2-spec-01';
const SEED = 3662892709;
const A = 'PPSA99581', B = 'PPSA99587', C = 'PPSA99588', D = 'PPSA99589';
const ARMS = [['a', A], ['b', B], ['c', C], ['d', D]];
const SHARDS = {
  [A]: 'deploy-162/apr-model-02/shards.json',
  [B]: 'ops/mtp-abc/build-iq2-b/shards.json',
  [C]: 'ops/mtp-abc/build-iq2-c/shards.json',
  [D]: 'ops/mtp-abc/build-iq2-d/shards.json',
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

// Fresh-boot checks shared by all arms, mirroring gate-iq1-pair.js.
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
  // Speculative-decode evidence: every draft/acceptance/dflash/mtp line, plus
  // a parsed acceptance summary when the server reports one.
  const specLines = raw.split('\n').filter(l => /spec|draft|accept|dflash|mtp|ngram/i.test(l));
  evidence.specLog = specLines.slice(-40);
  const acc = specLines.join('\n').match(/([\d.]+)\s*%\s*\((\d+)\/(\d+)[^)]*mean len(?:th)?\s*=?\s*([\d.]+)/i);
  evidence.acceptance = acc ? { pct: Number(acc[1]), accepted: Number(acc[2]), drafted: Number(acc[3]), meanLen: Number(acc[4]) } : null;
  const problem = specLines.find(l => /not initialized|failed to (init|load)|no draft/i.test(l));
  if (problem) evidence.specProblem = problem;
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
  seedProvenance: 'same seed as bench/apr-huihui-01.json / apr-huihui-02.json / apr-iq3-01.json / apr-iq1-01' };
const save = () => fs.writeFileSync(`bench/${LABEL}.json`, JSON.stringify(results, null, 2) + '\n');

for (const [key] of ARMS) preflight(`${LABEL}-${key}`);
assert.equal(await activeTitle(), A, 'Campaign must start on production PPSA99581');
const configBefore = await configHashes();
results.configBefore = configBefore;
save();
const engineTime = async run =>
  (await list(root)).find(e => e.name === `apr-${run}-engine.txt`)?.mtime ?? 0;
try {
  // Arm A: fresh cold restart of the production ngram-mod title.
  const prevA = await engineTime(aprRuns[A]);
  await activate(A, { restart: true, warm: false });
  await runArm('a', A, aprRuns[A], SHARDS[A], `${LABEL}-a`, prevA);
  // Arms B/C/D: switch between the installed IQ2 spec titles (cold boots).
  for (const [key, id] of ARMS.slice(1)) {
    const prev = await engineTime(aprRuns[id]);
    await activate(id, { warm: false });
    await runArm(key, id, aprRuns[id], SHARDS[id], `${LABEL}-${key}`, prev);
  }
} catch (e) {
  results.error = e.message;
  throw e;
} finally {
  save();
  results.restoreWarmup = await activate(A, { warm: true });
  results.configAfter = await configHashes();
  assert.deepEqual(results.configAfter, configBefore, 'Shared /data config drifted');
  results.restored = await activeTitle();
  assert.equal(results.restored, A);
  assert.match(await request(mgr + `text?path=${enc(`${root}/apr-${aprRuns[A]}-engine.txt`)}`),
    /VERDICT: ACTIVE \(2\/2 files/);
  // Paired comparison: each spec arm vs the ngram incumbent on rates + TTFT.
  const a = results.arms.a?.results;
  if (a) {
    const rates = ['prefill', 'cold', 'hot', 'warm'];
    const table = { a };
    const comparison = {};
    for (const [key] of ARMS.slice(1)) {
      const b = results.arms[key]?.results;
      if (!b) continue;
      table[key] = b;
      comparison[key] = Object.fromEntries([...rates, 'ttft'].map(k =>
        [k, { a: a[k], [key]: b[k], pct: +((b[k] / a[k] - 1) * 100).toFixed(2) }]));
    }
    console.table(table);
    results.comparison = comparison;
  }
  results.poolFreeGiB = Object.fromEntries(Object.entries(results.arms)
    .map(([k, v]) => [k, v?.poolFreeGiB]));
  results.acceptance = Object.fromEntries(Object.entries(results.arms)
    .map(([k, v]) => [k, v?.acceptance ?? null]));
  results.specProblems = Object.fromEntries(Object.entries(results.arms)
    .filter(([, v]) => v?.specProblem).map(([k, v]) => [k, v.specProblem]));
  results.finished = new Date().toISOString();
  save();
  console.log(a ? 'Campaign complete. bench/' + LABEL + '.json'
    : 'Campaign ended with an error; partial evidence in bench/' + LABEL + '.json');
}
