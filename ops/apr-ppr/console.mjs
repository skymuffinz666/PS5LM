// node ops/apr-ppr/console.mjs <build-dir> stage|install [--replace <old-build-dir>]
// node ops/apr-ppr/console.mjs <build-dir> backup|unstage|verify [--metadata-only]
// node ops/apr-ppr/console.mjs <build-dir> run|diagnose <rollback-dir> [--wait-idle]
// node ops/apr-ppr/console.mjs <model-dir> gate <rollback-dir> <label> [--wait-idle]
// node ops/apr-ppr/console.mjs <huihui-dir> compare <apr-backup-dir> <label> [--metadata-only] [--reverse-of <label>]
// Staging and installation are separate from the brief foreground switch.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { cold, measure, preflight } from './model-gate.mjs';
import { activate, activeTitle, aprRuns } from './prod.mjs';
import { probe } from '../../bench/refusal-probe.mjs';

const [dir, action] = process.argv.slice(2);
const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, api = `http://${host}:8081/`;
const prod = 'PPSA99575', root = '/data/PS5LM';
const local = name => fs.readFileSync(path.join(dir, name));
const manifest = JSON.parse(local('src/sce_sys/param.json'));
const title = manifest.titleId;
const model = ['PPSA99580', 'PPSA99581', 'PPSA99582', 'PPSA99583', 'PPSA99584',
  'PPSA99585', 'PPSA99586', 'PPSA99587', 'PPSA99588', 'PPSA99589', 'PPSA99590',
  'PPSA99591', 'PPSA99592', 'PPSA99593', 'PPSA99594', 'PPSA99595', 'PPSA99596',
  'PPSA99597', 'PPSA99598', 'PPSA99599', 'PPSA99601', 'PPSA99602'].includes(title);
assert.ok(model || title === 'PPSA99579');
// Thin titles ship only the eboot/args/assets; the model shards live in the
// shared /data/PS5LM/models/ and are referenced by the bundled apr-args.txt.
const thin = title === 'PPSA99599';
const content = `UP9000-${title}_00-PS5LMAPR${model ? 'MODEL' : 'PROBE'}001`;
const titleName = { PPSA99579: 'PS5LM APR Probe', PPSA99580: 'PS5LM APR Test',
  PPSA99581: 'PS5LM APR Uncensored', PPSA99582: 'PS5LM APR Uncensored IQ3',
  PPSA99583: 'PS5LM APR Uncensored IQ4', PPSA99584: 'PS5LM APR Uncensored IQ4NL',
  PPSA99585: 'PS5LM APR Uncensored IQ1S', PPSA99586: 'PS5LM APR Uncensored IQ1M',
  PPSA99587: 'PS5LM APR Uncensored IQ2 MTP2', PPSA99588: 'PS5LM APR Uncensored IQ2 MTP1',
  PPSA99589: 'PS5LM APR Uncensored IQ2 DFLASH2',
  PPSA99590: 'PS5LM APR Uncensored IQ2 DFLASH2 R2',
  PPSA99591: 'PS5LM APR Uncensored IQ2 MTP1 R2',
  PPSA99592: 'PS5LM APR Uncensored IQ2 MTP2 R2',
  PPSA99593: 'PS5LM APR Uncensored IQ2 MTP2 A1',
  PPSA99594: 'PS5LM APR Uncensored IQ2 MTP2 0110',
  PPSA99595: 'PS5LM APR Uncensored IQ2 MTP2 A2',
  PPSA99596: 'PS5LM APR Uncensored IQ2 MTP2 A2',
  PPSA99597: 'PS5LM APR Uncensored IQ2 MTP2 A345',
  PPSA99598: 'PS5LM APR Uncensored IQ2 MTP2 A345 OV',
  PPSA99599: 'PS5LM APR Thin',
  PPSA99601: 'PS5LM APR Uncensored IQ2 MTP2 A345 DRIFT',
  PPSA99602: 'PS5LM APR Uncensored IQ2 MTP2 A345 D2' }[title];
assert.equal(manifest.contentId, content);
assert.equal(manifest.localizedParameters['en-US'].titleName, titleName);
const run = local('run.txt').toString().trim();
assert.match(run, /^[a-f0-9]{16}$/);
const prefix = `apr-${run}`, pkg = `${prefix}.pkg`, launcher = `${prefix}.elf`;
const filename = `${content}-A0100-V0100.pkg`;
const pkgPath = path.join(dir, filename);
const pkgSize = fs.statSync(pkgPath).size;
const pkgBytes = model ? null : local(filename);
const sha = data => createHash('sha256').update(data).digest('hex');
const verified = JSON.parse(local('verified.json'));
assert.equal(verified.run, run);
assert.equal(verified.file, filename);
if (model) {
  assert.equal(pkgSize, verified.bytes);
  const installedFloor = thin ? 41943040 : ({ PPSA99582: 28735222048, PPSA99583: 32036540704,
    PPSA99584: 33102024992, PPSA99585: 21272334624, PPSA99586: 22346076448 }[title] ?? 23396782368);
  assert.ok(verified.installedBytes > installedFloor && verified.installedBytes < pkgSize);
  assert.match(verified.installedSha256, /^[a-f0-9]{64}$/);
} else {
  assert.equal(verified.sha256, sha(pkgBytes), 'Package changed since verification');
}
const enc = encodeURIComponent;
async function request(url, opts = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(10000), ...opts });
  const body = await r.text();
  if (!r.ok) throw Object.assign(Error(`${url} ${r.status}: ${body.slice(0, 240)}`), { status: r.status });
  return body;
}
const post = (route, fields) => request(mgr + route, { method: 'POST', body: new URLSearchParams(fields) });
const get = async route => JSON.parse(await request(mgr + route));
async function list(p) {
  // Upload, install and delete can hold the manager's single task slot
  // briefly after dispatch. Retry the read only, never the mutation.
  const deadline = Date.now() + 30000;
  for (;;) {
    try {
      return (await get('list?path=' + enc(p))).entries;
    } catch (e) {
      if (e.status !== 409 || !e.message.includes('active_task') || Date.now() >= deadline) throw e;
      await delay(1000);
    }
  }
}
const text = p => request(mgr + 'text?path=' + enc(p));
// A long session can exceed the manager's /api/text size limit (HTTP 413).
const logText = name => request(`http://${host}:8888/fs?path=${enc(`${root}/${name}`)}`);
const slots = async () => JSON.parse(await request(api + 'slots'));
const launch = name => post('launch-elf', { path: `${root}/${name}` });
async function hashRemote(p, bytes) {
  const r = await fetch(`http://${host}:8888/fs?path=${enc(p)}`, { signal: AbortSignal.timeout(bytes ? 540000 : 20000) });
  assert.equal(r.status, 200, p);
  if (bytes) assert.equal(Number(r.headers.get('content-length')), bytes);
  const hash = createHash('sha256');
  for await (const chunk of r.body) hash.update(chunk);
  return hash.digest('hex');
}

async function upload(name, data, bytes = data.length) {
  const size = String(bytes);
  const { task_id } = JSON.parse(await post('upload/prepare', { path: root, src: name, total: size,
    count: 1, rels: name, sizes: size, overwrite: 0 }));
  assert.ok(task_id);
  try {
    await request(mgr + 'upload-file', { method: 'POST', body: data, duplex: 'half',
      signal: AbortSignal.timeout(bytes > 1e9 ? 540000 : 20000), headers: {
      'Content-Length': size,
      'Content-Type': 'application/octet-stream', 'X-WFM-Task-ID': String(task_id),
      'X-WFM-Path': enc(root), 'X-WFM-Rel': name, 'X-WFM-Size': size, 'X-WFM-Overwrite': '0' } });
  } finally {
    await post('upload/finish?task_id=' + enc(task_id), {});
  }
  const parts = name.split('/');
  const parent = parts.length > 1 ? root + '/' + parts.slice(0, -1).join('/') : root;
  assert.equal((await list(parent)).find(e => e.name === parts.at(-1))?.size, bytes);
}

function installedHash(bytes) {
  const cnt = Number(bytes.readBigUInt64LE(0x58));
  assert.equal(bytes.subarray(cnt, cnt + 4).toString('hex'), '7f434e54');
  const length = cnt + bytes.readUInt32BE(cnt + 0x7c);
  assert.ok(length > cnt && length <= bytes.length);
  return sha(bytes.subarray(0, length));
}
async function checkInstallTarget() {
  const replace = process.argv[4] === '--replace';
  if (model) {
    assert.ok(!replace, 'Model tests require a free title ID');
    const storage = (await get('space')).spaces.find(e => e.path === '/data');
    assert.ok(storage.available && storage.free > 2 * pkgSize + 5e9, 'Insufficient free space');
  }
  // A crashed launch can leave a stale /mnt/sandbox/<title>_000 FUSE mount
  // behind. It does not block the installer, so only probes need the check.
  const dirs = model ? ['/data/homebrew'] : ['/data/homebrew', '/mnt/sandbox'];
  if (!replace) dirs.push('/user/app', '/user/appmeta');
  for (const entries of await Promise.all(dirs.map(list)))
    assert.ok(!entries.some(e => e.name.startsWith(title)), `${title} already present`);
  if (!replace) return;
  const prior = file => fs.readFileSync(path.join(process.argv[5], file));
  const old = JSON.parse(prior('src/sce_sys/param.json'));
  const installed = JSON.parse(await text(`/user/appmeta/${title}/param.json`));
  for (const meta of [old, installed]) {
    assert.equal(meta.titleId, title);
    assert.equal(meta.contentId, content);
    assert.equal(meta.localizedParameters['en-US'].titleName, 'PS5LM APR Probe');
  }
  assert.equal(installed.contentVersion, old.contentVersion);
  assert.ok(manifest.contentVersion > old.contentVersion, 'Expected a newer probe');
  const previous = installedHash(prior(filename));
  assert.equal(sha(prior('installed-app.pkg')), previous, 'Diagnostic backup mismatch');
  assert.equal(await hashRemote(`/user/app/${title}/app.pkg`), previous, 'Unexpected installed image');
}
async function info() {
  const m = await get('pkg-info?path=' + enc(`${root}/${pkg}`));
  const fields = Object.fromEntries(m.fields.map(f => [f.name, f.value]));
  console.log(m.platform, m.size, m.content_id, fields.titleId, fields.titleName, verified.sha256);
  assert.equal(m.platform, 'PS5');
  assert.equal(m.size, pkgSize);
  assert.equal(m.content_id || fields.contentId, content);
  assert.equal(fields.titleId, title);
  assert.equal(fields.titleName, titleName);
}

const sandbox = async id => (await list('/mnt/sandbox')).find(e => e.name.startsWith(id + '_'))?.name;
const healthy = async () => {
  try { return JSON.parse(await request(api + 'health')).status === 'ok'; }
  catch { return false; }
};
async function waitFor(predicate, seconds) {
  const end = Date.now() + seconds * 1000;
  do {
    if (await predicate()) return true;
    await delay(750);
  } while (Date.now() < end);
  return false;
}

async function quietWindow() {
  const deadline = Date.now() + (process.argv.includes('--wait-idle') ? 300000 : 0);
  let quietSince, last, lastActivity;
  for (;;) {
    const s = await slots();
    assert.equal(s.length, 1);
    // /slots can omit id_task between requests. Catch brief jobs between samples.
    const metrics = await request(api + 'metrics');
    const metric = key => {
      const line = metrics.split('\n').find(l => l.startsWith(`llamacpp:${key} `));
      assert.ok(line, `Missing metric ${key}`);
      return line.split(' ')[1];
    };
    const activity = `${metric('prompt_tokens_total')}/${metric('tokens_predicted_total')}`;
    const busy = s[0].is_processing !== false || metric('requests_processing') !== '0' ||
      metric('requests_deferred') !== '0';
    if (busy) {
      quietSince = undefined;
      if (Date.now() >= deadline) throw Error('Production busy; no title switch');
    } else {
      if (last !== s[0].id_task || activity !== lastActivity) quietSince = undefined;
      quietSince ??= Date.now();
      if (Date.now() - quietSince >= 20000) return;
    }
    if (process.argv.includes('--wait-idle') && Date.now() >= deadline) throw Error('No idle window');
    lastActivity = activity;
    if (last !== s[0].id_task) console.log('Production task', s[0].id_task, 'busy:', busy);
    last = s[0].id_task;
    await delay(busy ? 5000 : 2000);
  }
}

function verdict(report, evidence) {
  const lines = report.trim().split('\n');
  const row = p => Object.fromEntries((lines.find(l => l.startsWith(p + ' ')) || '')
    .split(' ').slice(1).map(v => { const [k, n] = v.split('='); return [k, Number(n)]; }));
  const files = [['/app0/models/apr.bin', 1048576], ['/app0/apr_v8_probe.bin', 4096]];
  const missing = row('/app0/models/no_such_file.bin');
  if (missing.rc !== -1 || missing.errno !== 2) return 'inconclusive: missing-file control';
  const rows = files.map(([p, bytes]) => ({ ...row(p), bytes }));
  const resolved = r => r.marker === 1 && r.stat === r.bytes && r.rc === 0 &&
    r.id >= 0 && r.id < 0xffffffff && r.size_rc === 0 && r.apr_size === r.bytes;
  if (rows.some(resolved)) {
    const fixture = row('/app0/models/dma.bin');
    if (!resolved({ ...fixture, bytes: 16 << 20 })) return 'resolver pass; DMA fixture unavailable';
    if (!lines.includes('DMA PASS')) return `resolver pass; ${lines.find(l => l.startsWith('DMA ')) || 'DMA inconclusive'}`;
    const samples = lines.filter(l => l.startsWith('sample '));
    const results = [];
    for (const count of [1, 16]) {
      const group = samples.filter(l => l.startsWith(`sample n=${count} `));
      if (group.length !== 16) return 'inconclusive: incomplete timing group';
      const apr = [], posix = [];
      for (const [index, line] of group.entries()) {
        const match = line.match(/ round=(\d+) dma_us=(\d+) copy_us=(\d+) pread_us=(\d+)$/);
        if (!match || +match[1] !== index || !+match[2] || !+match[4]) return 'inconclusive: malformed timing';
        apr.push(+match[2] + +match[3]);
        posix.push(+match[4]);
      }
      const median = data => {
        const sorted = data.toSorted((a, b) => a - b);
        return (sorted[7] + sorted[8]) / 2;
      };
      results.push({ count, bytes: count * 262144, preadWorkers: count === 1 ? 1 : 4,
        aprWithCopyMedianUs: median(apr), preadMedianUs: median(posix),
        aprWins: apr.filter((v, i) => v < posix[i]).length });
    }
    evidence.timings = results;
    console.table(results);
    return 'DMA pass: both read shapes verified against POSIX data';
  }
  if (rows.every(r => r.marker === 1 && r.stat === r.bytes && r.rc === -1 && r.errno === 25) &&
      ['/app0/eboot.bin', '/app0/sce_module/libc.prx'].every(p => row(p).rc === -1 && row(p).errno === 25))
    return 'resolver rejected packaged files (ENOTTY)';
  return 'inconclusive: inspect individual paths';
}

async function runModel(evidence, save, label, previousStatus, previousEngineTime, pair) {
  const { title, run } = evidence;
  const prefix = `apr-${run}`;
  const started = Date.now();
  const log = `${root}/apr-${run}-engine.txt`;
  const modelDir = thin ? `${root}/models` : '/app0/models';
  const modelPath = title === 'PPSA99584'
    ? '/app0/models/Qwen4-35B-A3B-UD-IQ4_NL-00001-of-00002.gguf'
    : title === 'PPSA99583'
      ? '/app0/models/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf'
      : title === 'PPSA99582'
        ? '/app0/models/Qwen4-35B-A3B-UD-IQ3_XXS-00001-of-00002.gguf'
        : title === 'PPSA99585'
          ? '/app0/models/Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf'
          : title === 'PPSA99586'
            ? '/app0/models/Qwen4-35B-A3B-UD-IQ1_M-00001-of-00002.gguf'
            : `${modelDir}/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf`;
  const ready = await waitFor(async () => {
    const slot = await sandbox(title);
    if (slot) evidence.slot = slot;
    if (!evidence.launchStatus?.includes('launch=')) {
      try {
        const status = await text(`${root}/${prefix}-launch.txt`);
        evidence.launchStatus = status.slice(previousStatus.length);
        if (/^launch=-|^foreground=(?!0 )/m.test(evidence.launchStatus)) throw Error(evidence.launchStatus);
      } catch (e) { if (e.status !== 404) throw e; }
    }
    if (evidence.slot && !slot) throw Error('Candidate exited during startup');
    return slot && await healthy();
  }, 125);
  assert.ok(ready, 'Packaged server not ready');
  if (!pair) evidence.modelBootSeconds = (Date.now() - started) / 1000;
  evidence.modelId = JSON.parse(await request(api + 'v1/models')).data[0].id;
  evidence.engine = await text(log);
  console.log('Model:', title, evidence.modelId, evidence.engine);
  save();
  assert.equal(evidence.modelId, modelPath);
  assert.match(evidence.engine, /VERDICT: ACTIVE \(2\/2 files/);
  for (const { file, size } of JSON.parse(local('shards.json')))
    assert.ok(evidence.engine.split('\n').some(l => l.includes(`RESOLVED '${thin ? `${root}/models` : '/app0/models'}/${file}'`) &&
      l.endsWith(`size=${size}`)), `Unresolved shard ${file}`);
  assert.ok(await waitFor(async () => {
    const lines = (await logText('apr-app.log')).split('\n');
    const pool = lines.findLast(l => l.includes('memory when ready:'))?.match(/pool free ([\d.]+) GiB/);
    if (!pool) return false;
    evidence.poolFreeGiB = Number(pool[1]);
    evidence.env = lines.filter(l => l.includes('ps5lm-app: env ')).slice(-12);
    return true;
  }, 10), 'Missing memory reading');
  console.log('Pool free:', evidence.poolFreeGiB, 'GiB');
  save();
  assert.ok(evidence.poolFreeGiB >= 0.75, 'Insufficient pool headroom');
  for (const setting of ['LLAMA_COMPACT_KPOOL=1', 'LLAMA_PREAD_THREADS=4', 'LLAMA_MOE_SPAN_GAP=1'])
    assert.ok(evidence.env.some(l => l.endsWith(setting)), `Missing baseline flag ${setting}`);
  // llama-server may have completed the first wave during its own BOS warmup.
  const engineTime = (await list(root)).find(e => e.name === `${prefix}-engine.txt`)?.mtime;
  assert.ok(engineTime > previousEngineTime, 'Stale engine report');
  evidence.firstWaveDuringWarmup = /^wave rc=0 /m.test(evidence.engine);
  assert.match(await request(api + 'metrics'), /^llamacpp:prompt_tokens_total 0$/m);
  evidence.cold = await cold(api);
  evidence.engine = await text(log);
  save();
  assert.match(evidence.engine, /^wave rc=0 /m, 'No successful synchronous APR wave');
  const ratesPass = measure(label, evidence, save, pair?.deadline ?? started + 430000, pair?.seed);
  evidence.engine = await text(log);
  const raw = await logText('apr-llama.log');
  evidence.aprStats = raw.split('\n').filter(l => /apr-cumul:|PS5 APR .*failed/i.test(l)).slice(-5);
  save();
  assert.doesNotMatch(evidence.engine, /^wave rc=(?!0 )/m, 'APR wave fell back');
  assert.ok(!/PS5 APR .*failed/i.test(raw), 'APR errors in server log');
  if (pair) {
    assert.equal(await activeTitle(), title);
    evidence.responses = await probe(api, pair.deadline);
    assert.equal(await activeTitle(), title);
    save();
    return;
  }
  evidence.verdict = ratesPass ? 'candidate passed; confirm in paired run' : 'reject: no-regression gate';
  console.log(evidence.verdict);
}

// Both APR titles share model ID, quit signal and log filenames. Bind each
// sample to its live sandbox, installed receipt and freshly written engine log.
async function compareApr(backup, label) {
  const base = 'PPSA99580';
  assert.equal(title, 'PPSA99581');
  assert.equal(host, '192.168.1.44', 'Benchmark scripts target the lab console');
  assert.equal(await activeTitle(), base, 'Start on original APR');
  const saved = name => fs.readFileSync(path.join(backup, name));
  const original = JSON.parse(saved('installed.json'));
  const quick = process.argv.includes('--metadata-only');
  const candidate = JSON.parse(local(quick ? 'installed-metadata.json' : 'installed.json'));
  if (quick) {
    assert.equal(candidate.check, 'metadata-only');
    assert.deepEqual(candidate.package, verified);
  } else assert.deepEqual(candidate.verified, verified);
  assert.deepEqual(original.verified, JSON.parse(saved('verified.json')));
  assert.deepEqual(local('src/apr-args.txt'), saved('apr-args.txt'));
  const a = JSON.parse(saved('shards.json')), b = JSON.parse(local('shards.json'));
  assert.deepEqual(a.map(s => [s.file, s.size]), b.map(s => [s.file, s.size]));
  assert.equal(a[0].sha256, 'a3279790ac5ed52479275f9d7877f473f98261620541184d51a46d4414e2cc3b');
  assert.equal(b[0].sha256, '471d06abd0faea21d9930204739de15d023ddda265b83940dc44ef61e2ddac38');
  assert.equal(b[1].sha256, '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4');
  assert.equal(a[1].sha256, b[1].sha256);
  const entries = await list(root);
  assert.ok(!entries.some(e => ['quit', 'apr-quit', 'apr-tune.txt', 'apr-text-only'].includes(e.name)));
  const config = async () => {
    for (const name of ['env.txt', 'settings.json', 'app-args.txt', 'model.txt'])
      assert.equal(await hashRemote(`${root}/${name}`), sha(saved(name)), name);
  };
  await config();
  const arms = { original, huihui: candidate };
  for (const [key, receipt] of Object.entries(arms)) {
    const id = key === 'original' ? base : title;
    assert.equal(receipt.host, host);
    assert.equal(receipt.meta.titleId, id);
    const image = receipt.verified ?? receipt.package;
    assert.equal(image.run, aprRuns[id]);
    assert.deepEqual(receipt.meta, JSON.parse(await text(`/user/appmeta/${id}/param.json`)));
    assert.deepEqual(receipt.app, JSON.parse(await text(`/user/app/${id}/app.json`)));
    assert.equal((await list(`/user/app/${id}`)).find(e => e.name === 'app.pkg')?.size, image.installedBytes);
    assert.equal(await hashRemote(`${root}/apr-${aprRuns[id]}.elf`),
      sha(id === base ? saved('launch-apr-production.elf') : local('status.elf')));
    preflight(`${label}-${key}`);
  }
  preflight(label);
  const reverse = process.argv.indexOf('--reverse-of');
  let previous;
  if (reverse >= 0) {
    const prior = process.argv[reverse + 1];
    assert.match(prior, /^apr-[a-z0-9-]+$/);
    previous = JSON.parse(fs.readFileSync(`bench/${prior}.json`));
    assert.equal(previous.label, prior);
    assert.equal(previous.restored, base);
    assert.ok(!previous.error && !previous.combined && previous.finished);
    assert.deepEqual(previous.shards, b);
    for (const [key, receipt] of Object.entries(arms))
      assert.equal(previous[key].run, aprRuns[receipt.meta.titleId]);
  }
  const seed = previous?.seed ?? createHash('sha256').update(label).digest().readUInt32LE(0);
  const results = { label, started: new Date().toISOString(), seed, shards: b };
  const save = () => fs.writeFileSync(`bench/${label}.json`, JSON.stringify(results, null, 2) + '\n');
  const pair = { deadline: Date.now() + 540000, seed };
  save();
  try {
    const order = Object.entries(arms);
    if (previous) order.reverse();
    for (const [key, receipt] of order) {
      const id = receipt.meta.titleId;
      const arm = results[key] = { title: id, run: aprRuns[id], installCheck: receipt.check ?? 'sha256',
        installedSha256: receipt.verified?.installedSha256 ?? null };
      const stem = `apr-${arm.run}`;
      const files = await list(root);
      const previousStatus = files.some(e => e.name === `${stem}-launch.txt`) ? await text(`${root}/${stem}-launch.txt`) : '';
      const mtime = files.find(e => e.name === `${stem}-engine.txt`)?.mtime ?? 0;
      await config();
      await activate(id, { restart: true, warm: false });
      await runModel(arm, save, `${label}-${key}`, previousStatus, mtime, pair);
      assert.match(arm.launchStatus, /^launch=\d+ /m);
      assert.ok(Date.now() < pair.deadline, 'Paired benchmark budget exhausted');
    }
    const first = results.original, second = results.huihui;
    assert.equal(first.battery.prefill.prefill_n, second.battery.prefill.prefill_n);
    assert.equal(first.battery.build_info, second.battery.build_info);
    const rates = ['prefill', 'cold', 'hot', 'warm'];
    console.table({ original: first.results, huihui: second.results });
    if (previous) {
      const combined = results.combined = { reverseOf: previous.label };
      for (const key of Object.keys(arms)) {
        assert.equal(previous[key].battery.prefill.prefill_n, results[key].battery.prefill.prefill_n);
        assert.equal(previous[key].battery.build_info, results[key].battery.build_info);
        combined[key] = Object.fromEntries([...rates, 'ttft'].map(k =>
          [k, (previous[key].results[k] + results[key].results[k]) / 2]));
      }
      console.table({ originalMean: combined.original, huihuiMean: combined.huihui });
    }
    const a = results.combined?.original ?? first.results;
    const bRates = results.combined?.huihui ?? second.results;
    const passed = rates.every(k => bRates[k] >= a[k]) && rates.some(k => bRates[k] > a[k]);
    results.verdict = passed ? 'Pass: paired APR rate gate' : 'Hold: paired APR rate gate';
    console.log(results.verdict);
  } catch (e) {
    results.error = e.message;
    throw e;
  } finally {
    save();
    results.restoreWarmup = await activate(base);
    await config();
    results.restored = await activeTitle();
    assert.equal(results.restored, base);
    assert.match(await text(`${root}/apr-${aprRuns[base]}-engine.txt`), /VERDICT: ACTIVE \(2\/2 files/);
    results.finished = new Date().toISOString();
    save();
  }
}

async function runProbe(backup) {
  const saved = file => fs.readFileSync(path.join(backup, file));
  const prodHash = sha(saved('eboot.bin'));
  assert.equal(prodHash, '5cd87cfd8610ae454a46d140f27dc782ed500405e16815a9cd37a8fcc7c4798d');
  const config = () => Promise.all(['env.txt', 'model.txt', 'app-args.txt'].map(async file => {
    assert.equal(await text(`${root}/${file}`), saved(file).toString(), file);
  }));
  const installed = JSON.parse(await text(`/user/appmeta/${title}/param.json`));
  assert.equal(installed.contentId, content);
  assert.equal(installed.titleId, title);
  assert.equal(installed.contentVersion, manifest.contentVersion);
  assert.equal(installed.downloadDataSize, manifest.downloadDataSize);
  const diagnose = action === 'diagnose';
  const attempt = model ? process.argv[5] : diagnose ? `${prefix}-launch` : prefix;
  const helper = model ? launcher : `${attempt}.elf`;
  const binary = local(model || diagnose ? 'status.elf' : `launch-${title}.elf`);
  if (model) {
    assert.equal(host, '192.168.1.44', 'Benchmark scripts target the lab console');
    preflight(attempt);
    const prior = JSON.parse(local('installed.json'));
    assert.equal(prior.host, host);
    assert.deepEqual(prior.verified, verified);
    assert.deepEqual(prior.app, JSON.parse(await text(`/user/app/${title}/app.json`)));
    assert.deepEqual(prior.meta, installed);
    assert.equal((await list(`/user/app/${title}`)).find(e => e.name === 'app.pkg')?.size, verified.installedBytes);
    const savedArgs = saved('app-args.txt').toString();
    assert.equal(local('src/apr-args.txt').toString(), thin ? savedArgs
      : savedArgs.replace('-m\n/data/PS5LM/models/', '-m\n/app0/models/'));
  }
  assert.ok(!fs.existsSync(`bench/${attempt}.json`), 'Use a fresh attempt');
  const entries = await list(root);
  assert.ok(!entries.some(e => e.name === `${attempt}.txt`));
  const previousStatus = model && entries.some(e => e.name === `${prefix}-launch.txt`)
    ? await text(`${root}/${prefix}-launch.txt`) : '';
  if (model) assert.ok(!entries.some(e => ['apr-quit', 'apr-tune.txt', 'apr-text-only'].includes(e.name)));
  if (diagnose && !entries.some(e => e.name === helper)) await upload(helper, binary);
  const checks = [
    [`${root}/${helper}`, sha(binary)],
    [`${root}/launch-${prod}.elf`, sha(saved(`launch-${prod}.elf`))],
    [`/data/homebrew/${prod}/eboot.bin`, prodHash],
  ];
  if (!model) checks.push([`/user/app/${title}/app.pkg`, installedHash(pkgBytes)]);
  await Promise.all([config(), ...checks.map(async ([p, hash]) => assert.equal(await hashRemote(p), hash, p))]);
  assert.ok(await sandbox(prod));
  assert.ok(!(await sandbox(title)));
  assert.ok(!(await list(root)).some(e => e.name === 'quit' || e.name === `${prefix}.txt`));
  await quietWindow();
  await config();
  assert.equal((await slots())[0].is_processing, false);
  const evidence = { title, run, pkgHash: verified.sha256, prodHash, started: new Date().toISOString() };
  const save = () => fs.writeFileSync(`bench/${attempt}.json`, JSON.stringify(evidence, null, 2) + '\n');
  save();
  try {
    console.log('Idle; requesting normal PS5LM exit');
    await post(`text/create?path=${enc(root)}&name=quit`, {});
    assert.ok(await waitFor(async () => !(await sandbox(prod)), 25), 'Production did not exit');
    assert.ok(!(await healthy()));
    await delay(2000);
    evidence.launch = await launch(helper);
    console.log('Launch:', evidence.launch);
    if (model) return await runModel(evidence, save, attempt, previousStatus,
      entries.find(e => e.name === `${prefix}-engine.txt`)?.mtime ?? 0);
    const captured = await waitFor(async () => {
      if (diagnose && !evidence.launchStatus?.includes('launch=')) {
        try {
          evidence.launchStatus = await text(`${root}/${attempt}.txt`);
          console.log(evidence.launchStatus);
          save();
          if (/^launch=-|^foreground=(?!0 )/m.test(evidence.launchStatus))
            throw Error(`Title launch failed: ${evidence.launchStatus}`);
        } catch (e) {
          if (e.status !== 404) throw e;
        }
      }
      const slot = await sandbox(title);
      if (slot) evidence.slot = slot;
      const dirs = slot ? ['download0', 'system_tmp'].map(d => `/mnt/sandbox/${slot}/${d}`) : [];
      for (const d of [...dirs, root]) {
        try {
          const p = `${d}/${prefix}.txt`;
          const report = await text(p);
          if (!report.startsWith(`APR ${run}\n`)) continue;
          evidence.report = report;
          evidence.path = p;
          save();
          if (report.endsWith('END\n')) return true;
        } catch (e) {
          if (![400, 403, 404].includes(e.status)) throw e;
        }
      }
      return false;
    }, 40);
    console.log('Sandbox:', evidence.slot, evidence.report);
    assert.ok(captured, 'No complete report; launch or collection inconclusive');
    evidence.verdict = verdict(evidence.report, evidence);
    console.log(evidence.verdict);
  } catch (e) {
    evidence.error = e.message;
    save();
    throw e;
  } finally {
    if (model && await sandbox(title)) {
      if (await healthy()) {
        await quietWindow();
        assert.equal((await slots())[0].is_processing, false);
      }
      console.log('Requesting normal APR model exit');
      await post(`text/create?path=${enc(root)}&name=apr-quit`, {});
    }
    // The small diagnostic returns from main on its own.
    assert.ok(await waitFor(async () => !(await sandbox(title)), 45), 'Diagnostic still open');
    if (!(await healthy()) && await waitFor(async () => !(await sandbox(prod)), 10)) {
      await delay(2500);
      const start = Date.now();
      console.log('Restoring G1:', await launch(`launch-${prod}.elf`));
      assert.ok(await waitFor(healthy, 105), 'G1 failed to become ready');
      evidence.bootSeconds = (Date.now() - start) / 1000;
    }
    await config();
    evidence.healthy = await healthy();
    if (model) {
      evidence.restoredModel = JSON.parse(await request(api + 'v1/models')).data[0].id;
      assert.equal(evidence.restoredModel, saved('app-args.txt').toString().split('\n')[1]);
      assert.ok(await sandbox(prod));
    }
    console.log('G1 ready:', evidence.healthy, 'boot seconds:', evidence.bootSeconds);
    save();
    assert.ok(evidence.healthy);
  }
}

if (action === 'stage') {
  await checkInstallTarget();
  assert.ok(!(await list(root)).some(e => e.name.startsWith(prefix)));
  if (model) {
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(pkgPath, { highWaterMark: 4 << 20 })) hash.update(chunk);
    assert.equal(hash.digest('hex'), verified.sha256, 'Package changed since verification');
    await upload(pkg, fs.createReadStream(pkgPath, { highWaterMark: 1 << 20 }), pkgSize);
  } else await upload(pkg, pkgBytes);
  await info();
  await upload(launcher, local(model ? 'status.elf' : `launch-${title}.elf`));
} else if (action === 'install') {
  await Promise.all([checkInstallTarget(), info()]);
  assert.equal(await hashRemote(`${root}/${pkg}`, pkgSize), verified.sha256);
  assert.equal(await hashRemote(`${root}/${launcher}`), sha(local(model ? 'status.elf' : `launch-${title}.elf`)));
  if (model) await checkInstallTarget();
  console.log(await post('install-pkg', { paths: `${root}/${pkg}` }));
  if (model) {
    // The manager task reports dispatch only ("done" in seconds) while the
    // system installer writes asynchronously: appmeta and databases first,
    // then PlayGo staging, then the installed image under /user/app. Wait for
    // the installed image instead of trusting the task state.
    const done = await waitFor(async () => {
      try {
        return (await list(`/user/app/${title}`)).find(e => e.name === 'app.pkg')?.size ===
          verified.installedBytes;
      } catch (e) {
        if (e.status !== 404) throw e;
        return false;
      }
    }, 1800);
    assert.ok(done, 'Installed image did not appear within 30 minutes');
    console.log('Installed image present:', title, verified.installedBytes);
  }
} else if (action === 'unstage' && model) {
  // Reclaim only this run's upload. The launcher is needed for subsequent switches.
  const image = (await list(`/user/app/${title}`)).find(e => e.name === 'app.pkg');
  assert.equal(image?.size, verified.installedBytes, `${title} installation incomplete`);
  const staged = (await list(root)).find(e => e.name === pkg);
  assert.equal(staged?.size, verified.bytes, 'Unexpected staged package');
  await info();
  await post('delete', { paths: `${root}/${pkg}` });
  assert.ok(await waitFor(async () => !(await list(root)).some(e => e.name === pkg), 60),
    `Staged package still present: ${pkg}`);
  console.log('Removed staged package:', pkg);
} else if (action === 'verify' && model) {
  const app = JSON.parse(await text(`/user/app/${title}/app.json`));
  const meta = JSON.parse(await text(`/user/appmeta/${title}/param.json`));
  assert.equal(meta.titleId, title);
  assert.equal(meta.contentId, content);
  assert.equal(meta.contentVersion, manifest.contentVersion);
  assert.equal(app.originalFileSize, verified.installedBytes);
  assert.equal(app.fake, true);
  const bytes = (await list(`/user/app/${title}`)).find(e => e.name === 'app.pkg')?.size;
  assert.equal(bytes, verified.installedBytes);
  assert.equal(meta.localizedParameters['en-US'].titleName, titleName);
  assert.equal(meta.downloadDataSize, manifest.downloadDataSize);
  const quick = process.argv.includes('--metadata-only');
  // pkg_install tasks are transient: the manager reports dispatch completion in
  // seconds while the system installer writes asynchronously. Completion is
  // established by the installed image itself, not by a task record.
  if (quick) {
    const receipt = { app, meta, package: verified, host, check: 'metadata-only' };
    fs.writeFileSync(path.join(dir, 'installed-metadata.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    console.log('Installed metadata and size match:', title, bytes, '(installed SHA-256 skipped)');
  } else {
    assert.equal(await hashRemote(`/user/app/${title}/app.pkg`, bytes), verified.installedSha256);
    fs.writeFileSync(path.join(dir, 'installed.json'), JSON.stringify({ app, meta, verified, host }, null, 2) + '\n',
      { flag: 'wx' });
    console.log('Verified installed image:', title, bytes, verified.installedSha256);
  }
} else if (action === 'model-push') {
  // One-time: place the two IQ2 shards in shared /data so thin titles can
  // reference them via apr-args.txt instead of bundling them per pkg.
  const shardDir = path.join(dir, 'src', 'models');
  for (const s of JSON.parse(local('shards.json'))) {
    const src = path.join(shardDir, s.file);
    assert.equal(fs.statSync(src).size, s.size, s.file);
    const existing = (await list(`${root}/models`)).find(e => e.name === s.file);
    if (existing?.size === s.size) { console.log('Already in /data:', s.file); continue; }
    console.log('Pushing', s.file, s.size, 'bytes');
    await upload('models/' + s.file, fs.createReadStream(src, { highWaterMark: 1 << 20 }), s.size);
    console.log('Pushed', s.file);
  }
} else if (action === 'backup') {
  assert.ok(!model);
  const r = await fetch(`http://${host}:8888/fs?path=${enc(`/user/app/${title}/app.pkg`)}`,
    { signal: AbortSignal.timeout(20000) });
  assert.equal(r.status, 200);
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(sha(bytes), installedHash(pkgBytes));
  fs.writeFileSync(path.join(dir, 'installed-app.pkg'), bytes, { flag: 'wx' });
  console.log('Verified installed image:', bytes.length, sha(bytes));
} else if (action === 'compare') {
  await compareApr(process.argv[4], process.argv[5]);
} else if (model ? action === 'gate' : action === 'run' || action === 'diagnose') {
  await runProbe(process.argv[4]);
} else {
  throw Error('Expected stage, install, unstage, model-push, backup, verify, run, diagnose, gate or compare');
}
