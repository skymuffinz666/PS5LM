// Production control surface after APR adoption (2026-12-12).
// Production title: PPSA99580 (APR-served, packaged model under /app0).
// Rollback title:  PPSA99575 (G1, /data model via pread) - never deleted.
// usage: node ops/apr-ppr/prod.mjs status|start|stop|rollback
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, api = `http://${host}:8081/`;
const root = '/data/PS5LM';
const APR_TITLE = 'PPSA99580', G1_TITLE = 'PPSA99575';
const APR_ELF = `${root}/launch-apr-production.elf`;
const G1_ELF = `${root}/launch-PPSA99575.elf`;
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const G1_MODEL = `${root}/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf`;
const enc = encodeURIComponent;

async function request(url, opts = {}) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), ...opts });
  const body = await r.text();
  if (!r.ok) throw Object.assign(Error(`${url} ${r.status}: ${body.slice(0, 200)}`), { status: r.status });
  return body;
}
const post = (route, fields) => request(mgr + route, { method: 'POST', body: new URLSearchParams(fields) });
const get = async route => JSON.parse(await request(mgr + route));
const text = p => request(mgr + 'text?path=' + enc(p));
const launch = name => post('launch-elf', { path: `${root}/${name}` });
const healthy = async () => {
  try { return JSON.parse(await request(api + 'health')).status === 'ok'; } catch { return false; }
};
const modelId = async () => (JSON.parse(await request(api + 'v1/models'))).data[0].id;
const metrics = async () => {
  const m = await request(api + 'metrics');
  const pick = k => m.split('\n').find(l => l.startsWith(`llamacpp:${k} `))?.split(' ')[1];
  return { processing: pick('requests_processing'), deferred: pick('requests_deferred'),
    promptTokens: pick('prompt_tokens_total'), predictedTokens: pick('tokens_predicted_total') };
};
async function waitFor(predicate, seconds) {
  const end = Date.now() + seconds * 1000;
  do {
    if (await predicate()) return true;
    await delay(2000);
  } while (Date.now() < end);
  return false;
}
async function idleQuiet() {
  const end = Date.now() + 300000;
  let since;
  for (;;) {
    const m = await metrics();
    const quiet = m.processing === '0' && m.deferred === '0';
    if (quiet) {
      since ??= Date.now();
      if (Date.now() - since >= 20000) return;
    } else since = undefined;
    if (Date.now() >= end) throw Error('Server busy; no idle window');
    await delay(3000);
  }
}
async function quitSignal(name) {
  if (!await healthy()) {
    try { await post('delete', { paths: `${root}/${name}` }); } catch {}
    return;
  }
  await post('text/create?path=' + enc(root) + '&name=' + name, {});
  assert.ok(await waitFor(async () => !await healthy(), 120), `Title did not exit via ${name}`);
  await delay(3000);
  try { await post('delete', { paths: `${root}/${name}` }); } catch {}
}
async function startApr() {
  if (await healthy()) {
    assert.equal(await modelId(), APR_MODEL, 'Server healthy but not the APR production model');
    console.log('APR production already running');
    return;
  }
  console.log('Launch:', await launch('launch-apr-production.elf'));
  assert.ok(await waitFor(async () => await healthy(), 300), 'APR production did not become ready');
  assert.equal(await modelId(), APR_MODEL);
  console.log('APR production ready');
}
async function stopApr() { await quitSignal('apr-quit'); }
async function rollbackG1() {
  if (await healthy()) {
    const id = await modelId();
    if (id === APR_MODEL) { await idleQuiet(); await stopApr(); }
    else if (id !== G1_MODEL) throw Error(`Unknown server model ${id}`);
  }
  if (await healthy()) { console.log('G1 already running'); return; }
  console.log('Launch:', await launch('launch-PPSA99575.elf'));
  assert.ok(await waitFor(async () => await healthy(), 300), 'G1 did not become ready');
  assert.equal(await modelId(), G1_MODEL);
  console.log('G1 (rollback) running');
}

const action = process.argv[2];
if (action === 'status') {
  const up = await healthy();
  const out = { healthy: up, model: up ? await modelId() : null, metrics: await metrics().catch(() => null) };
  try {
    const report = await text(`${root}/apr-caa3138ab1271e18-engine.txt`);
    out.engineVerdict = report.split('\n').find(l => l.startsWith('VERDICT:')) ?? null;
  } catch { out.engineVerdict = null; }
  const space = (await get('space')).spaces.find(e => e.path === '/data');
  out.freeGiB = +(space.free / 2 ** 30).toFixed(1);
  console.log(JSON.stringify(out, null, 1));
} else if (action === 'start') await startApr();
else if (action === 'stop') await stopApr();
else if (action === 'rollback') await rollbackG1();
else if (action === 'switch') {
  // Adoption switch G1 -> APR production with idle-window enforcement.
  if (await healthy() && await modelId() === APR_MODEL) console.log('APR production already running');
  else {
    if (await healthy()) {
      assert.equal(await modelId(), G1_MODEL, 'Unknown server model');
      await idleQuiet();
      await quitSignal('quit');
    }
    await startApr();
  }
} else throw Error('Expected status, start, stop, rollback or switch');
