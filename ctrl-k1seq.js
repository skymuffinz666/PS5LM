'use strict';
// Sequence-matched k1 control for the k6a gate's warm/hot "fails".
// The k6a gate ran: cold-TTFT -> battery -> screen-fresh -> screen-warm (cold TTFT FIRST, unlike
// the k5-era gate sequence). k6a (N=4) measured hot 31.4 (crit >=31.5, k1 hist 29.8) and warm 35.5
// (crit >=38.5, k1 hist 38.8; hist spread across builds 32.1-38.8). Mechanism check: warm decode is
// all-hit (no fills -> inline path) so LLAMA_PREAD_THREADS cannot slow it -- suspect sequence/state.
// This script runs the IDENTICAL sequence on the k1 env (post-REJECT-restore boot):
//   verify env (no PREAD_THREADS) -> cold TTFT -> battery k1ctrl -> screen fresh k1ctrl ->
//   screen warm k1ctrl-warm -> warm repeats k1ctrl-warm2/3 (variance sampling).
// Compare hot/warm vs k6a gate numbers to attribute the delta.
const fs = require('fs');
const { spawnSync } = require('child_process');
const MGR = 'http://192.168.1.44:8888';
const API = 'http://192.168.1.44:8081';
const P_ELF = '/data/PS5LM/launch-PPSA99575.elf';
const DIR = 'D:/AIProjects/PS5LM';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

const WORDS = ('ability able about above across act add admit affect afford agree air allow almost alone along already also always among amount animal another answer appear area argue arm around arrive art article ask attention away ball bank base beautiful begin below benefit between billion bit body book born budget build business buy call camera campaign cancer candidate capital car career carry center century certain chair challenge chance change character charge check child choice choose church citizen city claim class clean clear client clock close coach cold collect college color come common community company compare computer concern condition conference confirm consider contain content continue control cool corner cost could count country course cover create credit crime cultural current customer cut damage danger dark data daughter dead deal death decide decision deep defense degree demand democracy describe design desire detail determine develop device die difference difficult dinner direct doctor dog door doubt draw dream drive drop dry during each early earth ease east easy edge education effort egg eight either electric strong street structure student study stuff style subject success sudden suffer summer sun supply support sure surface sweet system table talk tax teacher team technology television tell ten term terrible text than thank theory there thick thin thing think third those though thought thousand threat three through throw thus ticket time tiny tip tired title today together token tomorrow tone tonight too tool top topic total touch tour toward town track trade traditional training travel treat tree trip trouble true trust try turn twelve twenty type typical unable under understand union unit university upon use used useful user usual value various very view village visit voice vote wait walk wall want war watch water wave way weak weapon wear weather week weight welcome west western what when whether which while white whole whose wide wife wild will win wind window wine wing winner winter wish within without woman wonder wood word work world worry worth write yard year yellow yes yesterday yet you young your yourself').split(/\s+/);
const mkPrefix = (n) => { const w = []; for (let i = 0; i < n; i++) w.push(WORDS[(i * 7919) % WORDS.length]); return w.join(' '); };
const sys = 'You are a helpful coding agent. ' + mkPrefix(4000);
const reqBody = { model: 'x', messages: [{ role: 'system', content: sys }, { role: 'user', content: 'Reply with exactly one word: ready.' }], max_tokens: 8, temperature: 0, chat_template_kwargs: { enable_thinking: false } };

const T0 = Date.now();
const log = (...a) => console.log(`[${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s]`, ...a);
const out = { ts: new Date().toISOString(), note: 'sequence-matched k1 control (N=8 default)', phases: {} };
function save() { fs.writeFileSync(`${DIR}/bench/ctrl-k1seq.json`, JSON.stringify(out, null, 1)); }

async function jfetch(url, opts = {}, t = 20000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(t) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 80)}: ${text.slice(0, 150)}`);
  return text;
}
async function health() { try { const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(4000) }); return r.ok; } catch { return false; } }
async function appLog() { return jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/app.log')}`, {}, 30000); }

async function restart() {
  if (await health()) {
    try { await jfetch(`${MGR}/api/text/create?path=${enc('/data/PS5LM')}&name=quit`, { method: 'POST' }); } catch {}
    const end = Date.now() + 90000;
    while (Date.now() < end) { if (!(await health())) break; await sleep(3000); }
    await sleep(3000);
    const list = JSON.parse(await jfetch(`${MGR}/api/list?path=${enc('/data/PS5LM')}`));
    if ((list.entries || []).some((e) => e.name === 'quit')) {
      await jfetch(`${MGR}/api/delete`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'paths=' + enc('/data/PS5LM/quit') });
    }
  }
  const tLaunch = Date.now();
  await jfetch(`${MGR}/api/launch-elf`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'path=' + enc(P_ELF) }, 30000);
  const end = Date.now() + 600000;
  while (Date.now() < end) { if (await health()) break; await sleep(5000); }
  if (!(await health())) throw new Error('no health after launch');
  const bootS = +((Date.now() - tLaunch) / 1000).toFixed(1);
  await sleep(3000);
  return bootS;
}

async function timedStream(label) {
  const w0 = Date.now();
  const res = await fetch(`${API}/v1/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...reqBody, stream: true }), signal: AbortSignal.timeout(600000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let ttftMs = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let ix;
    while ((ix = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, ix).trim(); buf = buf.slice(ix + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      let j; try { j = JSON.parse(payload); } catch { continue; }
      const delta = j.choices && j.choices[0] && j.choices[0].delta;
      if (ttftMs === null && delta && delta.content) ttftMs = Date.now() - w0;
    }
  }
  log(`${label}: ttft ${ttftMs}ms`);
  return { label, ttft_ms: ttftMs };
}

function runNode(script, args, phaseName) {
  const t = Date.now();
  const r = spawnSync('node', [script, ...args], { cwd: DIR, encoding: 'utf8', timeout: 1500000, maxBuffer: 64 * 1024 * 1024 });
  const dt = ((Date.now() - t) / 1000).toFixed(0);
  fs.appendFileSync(`${DIR}/bench/ctrl-k1seq.log`, `\n=== ${phaseName} (${dt}s, status=${r.status}) ===\n${(r.stdout || '') + (r.stderr || '')}\n`);
  log(`${phaseName}: ${dt}s status=${r.status}`);
  return { status: r.status, seconds: +dt };
}

const readJson = (p) => { try { return JSON.parse(fs.readFileSync(`${DIR}/bench/${p}`, 'utf8')); } catch { return null; } };

(async () => {
  fs.writeFileSync(`${DIR}/bench/ctrl-k1seq.log`, `k1 sequence control start ${out.ts}\n`);

  // 0. verify env is k1 (post-REJECT-restore); restart for a clean boot regardless
  const envTxt = await jfetch(`${MGR}/api/text?path=${enc('/data/PS5LM/env.txt')}`);
  out.env_before = envTxt;
  log(`env.txt: ${JSON.stringify(envTxt)}`);
  if (envTxt.includes('PREAD_THREADS')) throw new Error('env still has PREAD_THREADS -- REJECT restore incomplete?');
  const bootS = await restart();
  const logTxt = await appLog();
  const envLines = logTxt.split('\n').filter((l) => /ps5lm-app: env /.test(l)).slice(-4);
  const preadAbsent = !envLines.some((l) => l.includes('LLAMA_PREAD_THREADS'));
  out.phases.boot = { boot_to_ready_s: bootS, env_lines: envLines, pread_absent: preadAbsent };
  log(`boot ${bootS}s; PREAD_THREADS ${preadAbsent ? 'absent (k1 control OK)' : 'PRESENT -- WRONG STATE'}`);
  if (!preadAbsent) throw new Error('env verification failed');

  // 1. cold TTFT (first request, sequence-matched)
  out.phases.cold_ttft = await timedStream('ctrl-cold'); save();

  // 2. battery
  out.phases.battery = runNode('battery-159.js', ['k1ctrl', 'reg,prefill'], 'battery');
  out.battery = readJson('battery-159-k1ctrl.json'); save();

  // 3. screen fresh
  out.phases.screen_fresh = runNode('depth-proper.js', ['k1ctrl', '--screen'], 'screen-fresh');
  out.screen_fresh = readJson('bench-depth-screen-k1ctrl.json'); save();

  // 4. screen warm + 2 repeats (variance)
  out.phases.screen_warm = runNode('depth-proper.js', ['k1ctrl-warm', '--screen'], 'screen-warm');
  out.screen_warm = readJson('bench-depth-screen-k1ctrl-warm.json'); save();
  out.phases.warm2 = runNode('depth-proper.js', ['k1ctrl-warm2', '--screen'], 'screen-warm2');
  out.warm2 = readJson('bench-depth-screen-k1ctrl-warm2.json'); save();
  out.phases.warm3 = runNode('depth-proper.js', ['k1ctrl-warm3', '--screen'], 'screen-warm3');
  out.warm3 = readJson('bench-depth-screen-k1ctrl-warm3.json'); save();

  // 5. comparison
  const g = readJson('gate-k6a.json');
  const cmp = {
    k6a_N4: { ttft: g && g.phases.cold_ttft.ttft_ms, hot: g && g.screen_fresh && g.screen_fresh.samples.find((s) => s.sample === 'hot')?.decode_tok_s, cold: g && g.screen_fresh && g.screen_fresh.samples.find((s) => s.sample === 'cold')?.decode_tok_s, warm: g && g.screen_warm && g.screen_warm.avg },
    k1_ctrl: {
      ttft: out.phases.cold_ttft.ttft_ms,
      hot: out.screen_fresh && out.screen_fresh.samples.find((s) => s.sample === 'hot')?.decode_tok_s,
      cold: out.screen_fresh && out.screen_fresh.samples.find((s) => s.sample === 'cold')?.decode_tok_s,
      warm: out.screen_warm && out.screen_warm.avg,
      warm2: out.warm2 && out.warm2.avg, warm3: out.warm3 && out.warm3.avg,
    },
  };
  out.comparison = cmp;
  console.log('\n=== SEQUENCE-MATCHED COMPARISON ===');
  console.log(JSON.stringify(cmp, null, 1));
  console.log('k1 historical: ttft 17095-17608, cold 25.3, hot 29.8, warm 38.8 (spread across builds: warm 32.1-38.8, hot 29.8-32.65)');
  save();
  log('saved bench/ctrl-k1seq.json');
})().catch((e) => { console.error('FATAL', e.message); out.fatal = e.message; save(); process.exit(1); });
