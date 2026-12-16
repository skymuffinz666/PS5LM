// The IQ2 APR packages share one /v1/models ID; IQ3, IQ4, IQ4NL, IQ1S and IQ1M differ. Check the live sandbox.
// usage: node ops/apr-ppr/prod.mjs status|start|stop|rollback|switch|warmup|original|huihui|iq3|iq4|iq4nl|iq1s|iq1m|mtp2|mtp2sc|mtp2a1|mtp2a2|mtp2a345|mtp2a345ov|thin|drift|mtp1|dflash2
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const host = process.env.PS5_HOST || '192.168.1.44';
const mgr = `http://${host}:8888/api/`, api = `http://${host}:8081/`;
const root = '/data/PS5LM';
const G1 = 'PPSA99575', original = 'PPSA99580', huihui = 'PPSA99581', iq3 = 'PPSA99582',
  iq4 = 'PPSA99583', iq4nl = 'PPSA99584', iq1s = 'PPSA99585', iq1m = 'PPSA99586';
export const dflash2 = 'PPSA99590', mtp1 = 'PPSA99591', mtp2 = 'PPSA99592',
  mtp2sc = 'PPSA99594', mtp2a1 = 'PPSA99593', mtp2a2 = 'PPSA99596',
  mtp2a345 = 'PPSA99597', mtp2a345ov = 'PPSA99598', thin = 'PPSA99599',
  drift = 'PPSA99601', drift2 = 'PPSA99602';
// Production 2026-12-15: A345-RS + PF24 (QSA rows, GDN replay and MoE cache
// updates on 17cc84664 + PS5 overlay). Headless fresh/mid 40K fill 317.4/323.0,
// cold decode 47.6/49.7, hot 56.9/55.6. See bench/apr-a345-off-pf24.json.
// mtp2a2 (PPSA99596) is the tested rollback. Its 932f43631b67f268 prefix
// states and A345 replay states coexist, but must never be cross-loaded.
// n2 (PPSA99592, MTP n2 R2) was production 2026-12-13: back-to-back
// battery winner (54.7 tok/s steady vs n1 48.7, stable 44.3, dflash2 28.2).
// mtp2sc (PPSA99594, MTP n2 + 0110 sys-cache restore guards + --sys-cache-dir)
// was production 2026-12-13 10:45 PM: step-3 gate PASS (needle TTFT
// 8.80 -> 2.87 s, depth avg 46.0 = baseline, reg PASS, pool 0.98).
// mtp2a1 (PPSA99593, #33784 GCN large tile + #33170 topk_moe register
// bounds + #34398 in-place scheduler growth) was production
// 2026-12-15 12:33 AM (gate PASS: steady decode 47.4-48.2 cold /
// 48.4-50.3 hot vs baseline 44.2/47.9; prefill 344.0 vs 327.4 fresh
// baseline, flat vs 344.8 ref; fresh-boot cold dip matched by a fresh
// prod control at 40.5; reg PASS; pool 1.00). PPSA99594 stays installed
// as rollback.
// thin (PPSA99599) 2026-12-15: the fast-iteration title. Same A345-RS code as
// production, but the pkg ships only eboot/args/assets (~82 MB) and the model
// streams from the shared /data/PS5LM/models/. Raw /data files are APR-resolvable
// but NOT DMA-mappable (errno 25), so thin always runs the pread path - compare
// its prefill/decode against the APR production pins, not expecting APR rates.
// drift (PPSA99601) 2026-12-15: full-drift FAT rebuild - the Dec-14 synced
// tree (17cc84664 + a345-ps5.patch, batch A #33704/#33784/#30190/#33170/
// #30738 + tier-2 QSA row-lists #33007 et al). Same args/shards as RS prod.
// Paired cert a345-drift vs a345-off-pf24: wins every metric, fresh+mid -
// short +2.3%, fill +2.6%, cold +3.0% (48.6->50.1), hot +3.0% (56.2->57.9),
// decode harmonic +3.0%; acceptance identical 57.93%. Promoted 2026-12-16;
// mtp2a345 (PPSA99597) stays installed as rollback.
// drift2 (PPSA99602, D2) 2026-12-16: drift + upstream #33473 (large prefill
// scratch as MoE cache during decode - the decode-side expert-cache lever)
// + #34737 (mtmd F16 K/V cast). Tree: 17cc84664 + patch + f2eb66341 +
// 08298222f. Args/shards identical. Candidate, not yet pinned as production.
const production = drift;
export const aprRuns = { [original]: 'caa3138ab1271e18', [huihui]: '1af61b5b344742ec',
  [iq3]: '3077b023c6bcef5b', [iq4]: '7c8f27a8727f96ef', [iq4nl]: '1e6aeb1f0396f353',
  [iq1s]: '013564f4499793b6', [iq1m]: '9dfee4de60c9230b',
  // R1 titles removed 2026-12-13; pins kept so old sandboxes would still resolve.
  PPSA99587: 'e53f0b342f14693a', PPSA99588: '793d03b1e4107e3f', PPSA99589: 'bb1f0a9dfce24c8e',
  [mtp2]: '398c6ef0f0d9dab4', [mtp1]: '16371f8472aaf861',
  [mtp2sc]: 'a9ca96b187cc0091',
  // #162 arm A1 test title (PPSA99593): #33784 + #33170 + #34398 on the prod stack.
  [mtp2a1]: '62a7b6288a930ea2',
  [mtp2a2]: 'aa0e7f49da29949c',
  [mtp2a345]: '7f5bea8761b9c108',
  [mtp2a345ov]: '11a4a3b53dae558f',
  [thin]: 'bf32b8ddc63c8f8e',
  [drift]: 'f42966a5b3aabbec',
  [drift2]: '1d24058232a8eedd',
  [dflash2]: '881e6f33afa0e520' };
const launcherHashes = {
  [original]: '0697367760fb3ef406151b5bffd35815ad3fdf4a0fd25d777049df981f07bbeb',
  [huihui]: 'a61ff71b33c4629601ac570114058d886e6c487482fe9e188f940a317a4ceff5',
  [iq3]: 'a295125956a56800676e316f72af874a0f0daed58d73a8c69ed43975ed4caf00',
  [iq4]: 'e976687de7d62b94dcafa8ab77136d45b66ef0838b0957f76da4927b2d0a903c',
  [iq4nl]: 'b65958197ed0d4acfc48f7792ca44f11b27742c07515800b9390ee4bb6cdedd2',
  [iq1s]: 'b43ff0186233039984ee101b1c94c3472db16f370195894ffcd8a739f251adcd',
  [iq1m]: 'd37eef26a49c0beffe0fc4f5352881ed21a1216ebd91ed03ff9390df27862eb3',
  [mtp2]: 'b1a838cecd3f37d711051a514ef0b9aa71c4767a82add56af150d645ea09cca7',
  [mtp2sc]: 'e0b0686996cf344665b438895596e268594ce8f811cceebbbfd8a47f54806db3',
  [mtp1]: '95ac6709e8a859c9b92944e2e7442112b9e3eefdef1276273f0a904670bdc524',
  [mtp2a1]: '889e6f7ac5c9213daea6d141704c3571d76dceb94b35f14f6b87cf1e204927be',
  [mtp2a2]: '24de3fc1c24d88f82b98bd61ea2993db88af321a9678e80e05d95dc97cf1b2ef',
  [mtp2a345]: '3fa04b8a1baf683dbf5f6fd0bbd288a022f361bf7d91bfc03f062ee48991f0d0',
  [mtp2a345ov]: '517dcbf817729bd8986717885406f3e385a8eabcbd18e616dfc67296c6540a73',
  [thin]: 'f1e9b0c7fc3fd8aa0326406392f865c1394c97464a0ca15b7df120bf3ae5ed0d',
  [drift]: 'a2389c5a41b1843b9eb800a66ad6bc9676e914382f8853f833ffb78bc9627e24',
  [drift2]: '4c4cf1611fa2a5cceea0a6313c4cea9d8403866dafbabbdaF3BA48AD6283F96A'.toLowerCase(),
  [dflash2]: '81c437f1bd149ab05c80353727bfeb7bfd55a13537fddd1b02d4ffee8162c30a',
  [G1]: '8c49a6ed3457d088856926b16fde27d8598606ca96c63a43784323641dd03340',
};
const APR_MODEL = '/app0/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf';
const APR_MODEL_IQ3 = '/app0/models/Qwen4-35B-A3B-UD-IQ3_XXS-00001-of-00002.gguf';
const APR_MODEL_IQ4 = '/app0/models/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf';
const APR_MODEL_IQ4NL = '/app0/models/Qwen4-35B-A3B-UD-IQ4_NL-00001-of-00002.gguf';
const APR_MODEL_IQ1S = '/app0/models/Qwen4-35B-A3B-UD-IQ1_S-00001-of-00002.gguf';
const APR_MODEL_IQ1M = '/app0/models/Qwen4-35B-A3B-UD-IQ1_M-00001-of-00002.gguf';
const installedSizes = { [original]: 23446552576, [huihui]: 23446552576,
  [iq3]: 28775153664, [iq4]: 32089833472, [iq4nl]: 33131397120,
  [iq1s]: 21321482240, [iq1m]: 22396469248,
  [mtp2]: 23446552576, [mtp1]: 23446552576, [dflash2]: 23446552576,
  [mtp2sc]: 23446552576, [mtp2a1]: 23446552576, [mtp2a2]: 23446683648,
  [mtp2a345]: 23419092992, [mtp2a345ov]: 23419092992, [thin]: 82116608,
  [drift]: 23419092992, [drift2]: 23419092992 };
const G1_MODEL = `${root}/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf`;
const enc = encodeURIComponent;

// Boot warmup (lever #5, upstream-watch.md): the first request after boot pays a
// ~3 s cold tax (one-time engine init + general warmup). A ~500-token synthetic
// request captures 85-91% of it, content-independently. Warm only a COLD, IDLE
// title: never interrupt active generation, and skip once any request has been
// served (idempotent). Prompt mirrors the measured 493-token boot-3 warmup.
const WARMUP_WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const warmupPrompt = () => {
  const w = [];
  for (let i = 0; i < 450; i++) w.push(WARMUP_WORDS[(i * 7919) % WARMUP_WORDS.length]);
  return 'You are a helpful coding agent. ' + w.join(' ');
};
async function warmupApr(force = false) {
  try {
    const m = await metrics();
    if (m.processing !== '0' || m.deferred !== '0') { console.log('Warmup skipped: server busy (active request)'); return { skipped: 'busy' }; }
    if (!force && m.promptTokens !== '0') { console.log('Warmup skipped: already served a request (warm)'); return { skipped: 'warm' }; }
    const body = JSON.stringify({
      model: 'x',
      messages: [{ role: 'system', content: warmupPrompt() }, { role: 'user', content: 'Reply with exactly one word: ready.' }],
      max_tokens: 1, temperature: 0, chat_template_kwargs: { enable_thinking: false },
    });
    const t0 = Date.now();
    const r = await fetch(api + 'v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(120000),
    });
    const txt = await r.text();
    if (!r.ok) { console.log(`Warmup failed: HTTP ${r.status} ${txt.slice(0, 120)}`); return { error: r.status }; }
    let usage = null; try { usage = JSON.parse(txt).usage; } catch {}
    const ms = Date.now() - t0;
    console.log(`Warmup complete in ${ms} ms${usage && usage.prompt_tokens ? ` (prompt ${usage.prompt_tokens} tok)` : ''}`);
    return { ms, prompt_tokens: usage && usage.prompt_tokens };
  } catch (e) { console.log(`Warmup error (non-fatal): ${e.message}`); return { error: e.message }; }
}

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
export async function activeTitle() {
  const { entries } = await get('list?path=' + enc('/mnt/sandbox'));
  const active = [];
  for (const entry of entries) {
    const id = entry.name.split('_')[0];
    if (!Object.hasOwn(aprRuns, id) && id !== G1 && id !== 'PPSA99579') continue;
    // A normal exit can leave only the shared data mount behind. Keep it
    // intact, but don't mistake it for a title with app0 still mounted.
    let mounts;
    try {
      mounts = (await get('list?path=' + enc(`/mnt/sandbox/${entry.name}`))).entries;
    } catch (e) {
      if (e.status === 404) continue; // disappeared during shutdown
      throw e;
    }
    if (mounts.length === 1 && mounts[0].name === 'data' && mounts[0].type === 'd') continue;
    active.push(id);
  }
  assert.ok(active.length <= 1, `Multiple PS5LM titles: ${active}`);
  return active[0] ?? null;
}

async function idleQuiet() {
  const end = Date.now() + 300000;
  let since, counters;
  for (;;) {
    const [m, slots] = await Promise.all([metrics(), request(api + 'slots').then(JSON.parse)]);
    assert.ok(m.promptTokens && m.predictedTokens, 'Missing activity counters');
    const activity = `${m.promptTokens}/${m.predictedTokens}/${slots[0]?.id_task}`;
    const quiet = m.processing === '0' && m.deferred === '0' && slots.length === 1 && slots[0].is_processing === false;
    if (activity !== counters) since = undefined;
    counters = activity;
    if (quiet) {
      since ??= Date.now();
      if (Date.now() - since >= 20000) return;
    } else since = undefined;
    if (Date.now() >= end) throw Error('Server busy; no idle window');
    await delay(3000);
  }
}
async function checkServer(id) {
  assert.ok(Object.hasOwn(aprRuns, id) || id === G1, 'Unknown server title');
  assert.equal(await activeTitle(), id, 'Unexpected PS5LM sandbox');
  assert.equal(await modelId(), id === G1 ? G1_MODEL : id === iq3 ? APR_MODEL_IQ3
    : id === iq4 ? APR_MODEL_IQ4 : id === iq4nl ? APR_MODEL_IQ4NL
      : id === iq1s ? APR_MODEL_IQ1S : id === iq1m ? APR_MODEL_IQ1M
        : id === thin ? `${root}/models/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf`
          : APR_MODEL,
    'Unexpected model');
}

// A failed speculator can leave a healthy target-only server. Check the
// current boot before a warmup or handover, without sending an inference.
async function checkSpecBoot(id) {
  const props = JSON.parse(await request(api + 'props'));
  assert.equal(props.default_generation_settings?.n_ctx, 69632, 'Unexpected IQ2 context');
  assert.equal(props.modalities?.vision, true, 'IQ2 booted without the projector');
  const report = await text(`${root}/apr-${aprRuns[id]}-engine.txt`);
  assert.match(report, /VERDICT: ACTIVE \(2\/2 files/, 'IQ2 target streaming inactive');
  let boot, pool;
  const ready = await waitFor(async () => {
    const log = await request(`http://${host}:8888/fs?path=${enc(`${root}/apr-app.log`)}`);
    const start = log.lastIndexOf('ps5lm-app: arg --log-file');
    if (start < 0) return false;
    const screen = log.lastIndexOf('ps5lm-app: dashboard ', start);
    boot = log.slice(screen > log.lastIndexOf('memory when ready:', start) ? screen : start);
    pool = boot.match(/memory when ready: .*?pool free ([\d.]+) GiB/);
    return !!pool;
  }, 12);
  assert.ok(ready, 'Missing memory reading for IQ2 startup');
  const args = boot.split(/\r?\n/).filter(l => l.includes('ps5lm-app: arg ')).map(l => l.split('ps5lm-app: arg ')[1]);
  const value = flag => args[args.lastIndexOf(flag) + 1];
  assert.equal(value('--moe-cache-mib'), '5888');
  if (id === mtp2a345 || id === mtp2a345ov || id === thin || id === drift || id === drift2) {
    assert.match(boot, /^ps5lm-app: dashboard off\r?$/m, 'Set PS5LM_SCREEN=off in apr-tune.txt before launch');
    assert.equal(value('--spec-type'), 'draft-mtp');
    assert.equal(value('-ctk'), 'q8_0');
    assert.equal(value('-ctv'), 'q4_0');
    assert.equal(value('--sys-cache-dir'), `${root}/syscache`);
    const fp = boot.match(/system cache: \d+ prefix state\(s\) in \/data\/PS5LM\/syscache for fp ([0-9a-f]{16})/)?.[1];
    assert.equal(fp, '13fbb6f378518708', 'Unexpected A345 replay cache fingerprint');
  }
  assert.equal(value('--spec-draft-n-max'), id === mtp1 ? '1' : (id === mtp2 || id === mtp2sc || id === mtp2a1 || id === mtp2a2 || id === mtp2a345 || id === mtp2a345ov || id === thin || id === drift || id === drift2) ? '2' : '7');
  if (id === dflash2) {
    assert.ok(boot.includes('dense block draft: moe_stream=0 (target=1)'), 'Missing draft-only streaming fix');
    assert.ok(boot.includes("adding speculative implementation 'draft-dflash2'"), 'DFlash2 did not initialize');
  } else {
    assert.ok(boot.includes('creating MTP draft context against the target model'), 'Missing MTP context');
  }
  assert.ok(!/failed to initialize speculative decoding context|speculative decoding not supported/.test(boot),
    'Speculative decoding unavailable');
  console.log(id, 'IQ2 APR active, vision loaded, pool free:', pool[1], 'GiB');
  assert.ok(Number(pool[1]) >= 0.75, `${id} below 0.75 GiB ready floor`);
}

async function stop(id) {
  // Only a refused connection indicates a title left behind by an exited server.
  // A busy timeout or a failed identity check must never trigger a quit.
  let up = true;
  try {
    await checkServer(id);
  } catch (e) {
    if (e.cause?.code !== 'ECONNREFUSED') throw e;
    // The server thread is gone. If app0 is unmounted too, the title already
    // exited and the quit file would only strand the next launch.
    if (await activeTitle() !== id) return;
    up = false;
  }
  const name = id === G1 ? 'quit' : 'apr-quit';
  if (up) {
    await idleQuiet();
    await checkServer(id);
    const m = await metrics();
    assert.ok(m.processing === '0' && m.deferred === '0', 'Server became busy');
  }
  await post('text/create?path=' + enc(root) + '&name=' + name, {});
  assert.ok(await waitFor(async () => !await activeTitle() && !await healthy(), 120), `Title did not exit via ${name}`);
  await delay(3000);
  const { entries } = await get('list?path=' + enc(root));
  if (entries.some(e => e.name === name)) await post('delete', { paths: `${root}/${name}` });
}

// Benchmarks can request a fresh, cold launch. Normal starts always auto-warm APR.
export async function activate(id, { restart = false, warm = true, switchTitle = true } = {}) {
  assert.ok(Object.hasOwn(launcherHashes, id), `No pinned launcher for ${id}`);
  const current = await activeTitle();
  const running = current === id && !restart;
  if (!running) {
    assert.ok(!current || switchTitle, `${current} running; use switch`);
    const name = id === G1 ? `launch-${G1}.elf` :
      id === production ? 'launch-apr-production.elf' : `apr-${aprRuns[id]}.elf`;
    const binary = await fetch(`http://${host}:8888/fs?path=${enc(`${root}/${name}`)}`, { signal: AbortSignal.timeout(10000) });
    assert.equal(binary.status, 200, `Missing launcher ${name}`);
    assert.equal(createHash('sha256').update(new Uint8Array(await binary.arrayBuffer())).digest('hex'),
      launcherHashes[id], `Wrong launcher ${name}`);
    if (id === G1) {
      const { entries } = await get('list?path=' + enc(`${root}/models`));
      for (const [part, size] of [[1, 11876524128], [2, 11520258240]]) {
        const name = `Qwen4-35B-A3B-UD-IQ2_XXS-0000${part}-of-00002.gguf`;
        assert.equal(entries.find(e => e.name === name)?.size, size, `Reacquire ${name} before G1 rollback`);
      }
    } else {
      if (id === dflash2) {
        const { entries } = await get('list?path=' + enc(`${root}/models`));
        const draft = entries.find(e => e.name === 'dflash-Qwen4-35B-A3B-Q8_0.gguf');
        assert.equal(draft?.size, 431124544, 'Missing or incomplete DFlash2 Q8_0 drafter');
      }
      const installed = await get('list?path=' + enc('/user/app'));
      assert.ok(installed.entries.some(e => e.name === id), `${id} is not installed; reinstall before switching`);
      const meta = JSON.parse(await text(`/user/appmeta/${id}/param.json`));
      assert.equal(meta.contentId, `UP9000-${id}_00-PS5LMAPRMODEL001`);
      if (id === mtp2a345 || id === mtp2a345ov || id === thin || id === drift || id === drift2) {
        // The incompatible earlier image had exactly the same installed size.
        const app = JSON.parse(await text(`/user/app/${id}/app.json`));
        assert.equal(app.pieces?.[0]?.url, `/user/data/PS5LM/apr-${aprRuns[id]}.pkg`, 'Unexpected A345 build');
        const pinned = { [mtp2a345]: '8173774EE8193DD9E5FA4C40D258C55F22B2DECF3FE6E1F269594A062088C90C',
          [mtp2a345ov]: 'EF50F33C8BEB4909EA649AE67168F75B66EB0CF61E526FEB7CD3393072080B53',
          [thin]: 'BB39D634E169566E3CB88B678B1D6661A5BA617AABEA4D090802C44C3CA6F3BA',
          [drift]: 'CE8841DCB5F6A9030D1401B1857869A2F6290C8D3FDE4C5A1B36286C6AB5E028',
          [drift2]: 'C39E6AE510A54BF6100F9A10A9E14021A0095110C8BFC8A5FDA411B8A6F5B1EF' };
        assert.equal(app.packageDigest, pinned[id], 'Unexpected A345 package digest');
      }
      const { entries } = await get('list?path=' + enc(`/user/app/${id}`));
      assert.equal(entries.find(e => e.name === 'app.pkg')?.size, installedSizes[id],
        `${id} installation incomplete`);
    }
    if (current) await stop(current);
    else if (await healthy()) {
      // A title outside aprRuns (the loose ShadowMount folder PPSA99600)
      // holds the port; quit it the same quiet way.
      await idleQuiet();
      await post('text/create?path=' + enc(root) + '&name=apr-quit', {});
      assert.ok(await waitFor(async () => !await healthy(), 120), 'Unknown title did not exit');
      await delay(3000);
      const { entries } = await get('list?path=' + enc(root));
      if (entries.some(e => e.name === 'apr-quit')) await post('delete', { paths: `${root}/apr-quit` });
    }
    assert.ok(!await activeTitle() && !await healthy(), 'PS5LM is still running');
    const { entries } = await get('list?path=' + enc(root));
    assert.ok(!entries.some(e => e.name === (id === G1 ? 'quit' : 'apr-quit')), 'Quit signal present');
    console.log('Launch:', id, await launch(name));
    assert.ok(await waitFor(healthy, 125), `${id} did not become ready`);
  }
  await checkServer(id);
  if ([dflash2, mtp1, mtp2, mtp2sc, mtp2a1, mtp2a2, mtp2a345, mtp2a345ov, drift, drift2].includes(id)) await checkSpecBoot(id);
  console.log(id, running ? 'already running' : 'ready');
  if (warm && id !== G1) return warmupApr();
}

async function status() {
  const [up, title] = await Promise.all([healthy(), activeTitle()]);
  const out = { healthy: up, title, production, model: up ? await modelId() : null,
    metrics: up ? await metrics() : null, engineVerdict: null };
  if (up && aprRuns[title]) {
    const report = await text(`${root}/apr-${aprRuns[title]}-engine.txt`);
    out.engineVerdict = report.split('\n').find(l => l.startsWith('VERDICT:')) ?? null;
  }
  const space = (await get('space')).spaces.find(e => e.path === '/data');
  out.freeGiB = +(space.free / 2 ** 30).toFixed(1);
  console.log(JSON.stringify(out, null, 1));
}

if (import.meta.main) {
  const action = process.argv[2];
  if (action === 'status') await status();
  else if (action === 'start' || action === 'switch') await activate(production, { switchTitle: action === 'switch' });
  else if (action === 'original') await activate(original);
  else if (action === 'huihui') await activate(huihui);
  else if (action === 'iq3') await activate(iq3);
  else if (action === 'iq4') await activate(iq4);
  else if (action === 'iq4nl') await activate(iq4nl);
  else if (action === 'iq1s') await activate(iq1s);
  else if (action === 'iq1m') await activate(iq1m);
  else if (action === 'mtp2') await activate(mtp2);
  else if (action === 'mtp2sc') await activate(mtp2sc);
  else if (action === 'mtp2a1') await activate(mtp2a1);
  else if (action === 'mtp2a2') await activate(mtp2a2);
  else if (action === 'mtp2a345') await activate(mtp2a345);
  else if (action === 'mtp2a345ov') await activate(mtp2a345ov);
  else if (action === 'thin') await activate(thin);
  else if (action === 'mtp1') await activate(mtp1);
  else if (action === 'dflash2') await activate(dflash2);
  else if (action === 'rollback') await activate(G1);
  else if (action === 'stop' || action === 'warmup') {
    const id = await activeTitle();
    assert.ok(aprRuns[id], 'No APR server running');
    if (action === 'stop') await stop(id);
    else { await checkServer(id); await warmupApr(true); }
  } else {
    throw Error('Expected status, start, stop, rollback, warmup, switch, original, huihui, iq3, iq4, iq4nl, iq1s, iq1m, mtp2, mtp2sc, mtp2a1, mtp2a2, mtp2a345, mtp2a345ov, thin, mtp1 or dflash2');
  }
}
