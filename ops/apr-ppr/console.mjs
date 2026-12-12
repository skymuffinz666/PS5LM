// node ops/apr-ppr/console.mjs <build-dir> stage|install [--replace <old-build-dir>]
// node ops/apr-ppr/console.mjs <build-dir> backup|verify
// node ops/apr-ppr/console.mjs <build-dir> run|diagnose <rollback-dir> [--wait-idle]
// node ops/apr-ppr/console.mjs <model-dir> gate <rollback-dir> <label> [--wait-idle]
// Staging and installation are separate from the brief foreground switch.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { cold, measure, preflight } from './model-gate.mjs';

const [dir, action] = process.argv.slice(2);
const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, api = `http://${host}:8081/`;
const prod = 'PPSA99575', root = '/data/PS5LM';
const local = name => fs.readFileSync(path.join(dir, name));
const manifest = JSON.parse(local('src/sce_sys/param.json'));
const title = manifest.titleId;
const model = title === 'PPSA99580';
assert.ok(model || title === 'PPSA99579');
const content = `UP9000-${title}_00-PS5LMAPR${model ? 'MODEL' : 'PROBE'}001`;
const titleName = model ? 'PS5LM APR Test' : 'PS5LM APR Probe';
assert.equal(manifest.contentId, content);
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
  assert.ok(verified.installedBytes > 23396782368 && verified.installedBytes < pkgSize);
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
const list = async p => (await get('list?path=' + enc(p))).entries;
const text = p => request(mgr + 'text?path=' + enc(p));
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
  assert.equal((await list(root)).find(e => e.name === name)?.size, bytes);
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
  const dirs = ['/data/homebrew', '/mnt/sandbox'];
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

async function runModel(evidence, save, label, previousStatus, previousEngineTime) {
  const started = Date.now();
  const log = `${root}/apr-${run}-engine.txt`;
  const modelPath = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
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
  evidence.modelBootSeconds = (Date.now() - started) / 1000;
  evidence.modelId = JSON.parse(await request(api + 'v1/models')).data[0].id;
  evidence.engine = await text(log);
  console.log('Model:', evidence.modelId, 'boot:', evidence.modelBootSeconds, evidence.engine);
  save();
  assert.equal(evidence.modelId, modelPath);
  assert.match(evidence.engine, /VERDICT: ACTIVE \(2\/2 files/);
  for (const { file, size } of JSON.parse(local('shards.json')))
    assert.ok(evidence.engine.split('\n').some(l => l.includes(`RESOLVED '/app0/models/${file}'`) &&
      l.endsWith(`size=${size}`)), `Unresolved shard ${file}`);
  assert.ok(await waitFor(async () => {
    const lines = (await text(`${root}/apr-app.log`)).split('\n');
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
  const ratesPass = measure(label, evidence, save, started + 430000);
  evidence.engine = await text(log);
  const raw = await text(`${root}/apr-llama.log`).catch(() => '');
  evidence.aprStats = raw.split('\n').filter(l => /apr-cumul:|PS5 APR .*failed/i.test(l)).slice(-5);
  save();
  assert.doesNotMatch(evidence.engine, /^wave rc=(?!0 )/m, 'APR wave fell back');
  assert.ok(!/PS5 APR .*failed/i.test(raw), 'APR errors in server log');
  evidence.verdict = ratesPass ? 'candidate passed; confirm in paired run' : 'reject: no-regression gate';
  console.log(evidence.verdict);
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
    assert.equal(local('src/apr-args.txt').toString(), saved('app-args.txt').toString()
      .replace('-m\n/data/PS5LM/models/', '-m\n/app0/models/'));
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
} else if (action === 'verify' && model) {
  const app = JSON.parse(await text(`/user/app/${title}/app.json`));
  const meta = JSON.parse(await text(`/user/appmeta/${title}/param.json`));
  assert.equal(meta.titleId, title);
  assert.equal(meta.contentId, content);
  assert.equal(meta.contentVersion, manifest.contentVersion);
  assert.equal(app.originalFileSize, verified.installedBytes);
  assert.equal(app.fake, true);
  assert.equal(await hashRemote(`/user/app/${title}/app.pkg`, verified.installedBytes), verified.installedSha256);
  // pkg_install tasks are transient: the manager reports dispatch completion in
  // seconds while the system installer writes asynchronously. Completion is
  // established by the installed image itself, not by a task record.
  fs.writeFileSync(path.join(dir, 'installed.json'), JSON.stringify({ app, meta, verified, host }, null, 2) + '\n',
    { flag: 'wx' });
  console.log('Verified installed image:', title, verified.installedBytes, verified.installedSha256);
} else if (action === 'backup') {
  assert.ok(!model);
  const r = await fetch(`http://${host}:8888/fs?path=${enc(`/user/app/${title}/app.pkg`)}`,
    { signal: AbortSignal.timeout(20000) });
  assert.equal(r.status, 200);
  const bytes = Buffer.from(await r.arrayBuffer());
  assert.equal(sha(bytes), installedHash(pkgBytes));
  fs.writeFileSync(path.join(dir, 'installed-app.pkg'), bytes, { flag: 'wx' });
  console.log('Verified installed image:', bytes.length, sha(bytes));
} else if (model ? action === 'gate' : action === 'run' || action === 'diagnose') {
  await runProbe(process.argv[4]);
} else {
  throw Error('Expected stage, install, backup, verify, run, diagnose or gate');
}
