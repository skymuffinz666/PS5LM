// Live PS5LM monitor: watch llama activity on the console in real time.
// Read-only; it never interrupts inference. Launched by ps5lm-watch.bat.
//
// usage: node ops/apr-ppr/watch.mjs [options]
//   --host IP      console/inference host (default $PS5_HOST or 192.168.1.44)
//   --interval MS  poll period (default 2000)
//   --tail N       log lines kept in the view (default 25)
//   --log NAME     tail a specific file in /data/PS5LM (e.g. apr-llama.log)
//   --full         detailed dashboard instead of the compact tok/s view
//   --once         print one sample and exit
//   --follow       append-only: stream new log lines (no screen redraws)
//   --for MS       stop after this long (default: run until Ctrl+C)
//
// The compact default view centres on throughput: current prefill/decode
// tok/s from consecutive /slots progress samples (idle gaps and task
// changes show '-' instead of diluting the rate), the active task's
// progress, queue depth, draft acceptance and /data free
// space. The full view (--full) adds the model, APR verdict, storage
// details and the running log tail.
import { aprRuns, activeTitle } from './prod.mjs';

const argv = process.argv.slice(2);
const flag = n => argv.includes('--' + n);
const arg = (n, fallback) => {
  const i = argv.indexOf('--' + n);
  if (i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) return argv[i + 1];
  const env = process.env['PS5_' + n.toUpperCase()];
  return env === undefined ? fallback : env;
};
const host = arg('host', '192.168.1.44');
const intervalMs = Math.min(60000, Math.max(500, parseInt(arg('interval', '2000'), 10) || 2000));
const tailLines = Math.max(1, parseInt(arg('tail', '25'), 10) || 25);
const forMs = parseInt(arg('for', '0'), 10) || 0;
const deadline = forMs > 0 ? Date.now() + forMs : 0;
const once = flag('once');
const follow = flag('follow');
const full = flag('full');
const logArg = argv.indexOf('--log');
const logOverride = logArg >= 0 && argv[logArg + 1] !== undefined && !argv[logArg + 1].startsWith('--')
  ? argv[logArg + 1] : null;
const tty = Boolean(process.stdout.isTTY);

const mgr = `http://${host}:8888/api/`;
const api = `http://${host}:8081/`;
const enc = encodeURIComponent;
const root = '/data/PS5LM';

const paint = (c, s) => (tty ? `${c}${s}\x1b[0m` : s);
const green = s => paint('\x1b[32m', s);
const yellow = s => paint('\x1b[33m', s);
const red = s => paint('\x1b[31m', s);
const dim = s => paint('\x1b[2m', s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clock = () => new Date().toLocaleTimeString('en-US', { hour12: true });
const trunc = (s, n = 158) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const num = v => { const x = +v; return Number.isFinite(x) ? x : null; };
const fmtRate = v => (v === null || v === undefined ? '-' : v.toFixed(1));
const pct = (done, total) => (total > 0 ? `${Math.round((100 * done) / total)}%` : '-');

async function grab(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const body = await r.text();
    return { ok: r.ok, body };
  } catch (e) { return { ok: false, body: e.message }; }
}
const tryJson = t => { try { return JSON.parse(t); } catch { return null; } };
const prom = (text, key) => num(text.split('\n').find(l => l.startsWith(`llamacpp:${key} `))?.split(' ')[1]);

// APR builds log to apr-app.log/apr-llama.log; G1 and the diagnostic write
// app.log/llama.log. Pick by the running title, falling back to the other.
// With no title running (model stopped), default to the production log so the
// last activity stays visible. --log NAME overrides everything.
async function fetchLog(title) {
  const order = logOverride ? [logOverride]
    : title && aprRuns[title] ? ['apr-app.log', 'app.log']
    : title ? ['app.log', 'apr-app.log']
    : ['apr-app.log', 'app.log'];
  let last = null;
  for (const name of order) {
    const r = await grab(mgr + 'text?path=' + enc(`${root}/${name}`));
    if (r.ok) return { name, ...r };
    last = { name, ...r };
  }
  return { name: order[0], ...last };
}

async function sample() {
  const t = Date.now();
  const [health, metrics, slots, space, title] = await Promise.all([
    grab(api + 'health'), grab(api + 'metrics'), grab(api + 'slots'),
    grab(mgr + 'space'), activeTitle().catch(() => null),
  ]);
  const up = health.ok && tryJson(health.body)?.status === 'ok';
  const [log, models, reports] = await Promise.all([
    fetchLog(title),
    up ? grab(api + 'v1/models').then(r => (r.ok ? tryJson(r.body)?.data?.[0]?.id ?? null : null)) : Promise.resolve(null),
    title && aprRuns[title]
      ? grab(mgr + 'text?path=' + enc(`${root}/apr-${aprRuns[title]}-engine.txt`))
          .then(r => (r.ok ? r.body.split(/\r?\n/).find(l => l.startsWith('VERDICT:')) ?? null : null))
      : Promise.resolve(null),
  ]);
  const freeGiB = (() => {
    if (!space.ok) return null;
    const e = tryJson(space.body)?.spaces?.find(x => x.path === '/data');
    return e ? e.free / 2 ** 30 : null;
  })();
  const mj = metrics.ok ? metrics.body : null;
  return {
    t, up, title, model: models, verdict: reports, freeGiB,
    mgrUp: space.ok,
    healthErr: health.ok ? null : health.body,
    metrics: mj && {
      processing: prom(mj, 'requests_processing'), deferred: prom(mj, 'requests_deferred'),
      prompt: prom(mj, 'prompt_tokens_total'), predicted: prom(mj, 'tokens_predicted_total'),
      specDraft: prom(mj, 'spec_decode_num_draft_tokens_total'),
      specAcc: prom(mj, 'spec_decode_num_accepted_tokens_total'),
    },
    slots: slots.ok ? tryJson(slots.body) : null,
    logName: log?.name ?? null,
    log: log?.ok ? log.body : null,
    logErr: log?.ok ? null : log?.body ?? 'no response',
  };
}

// Current phase speed from consecutive /slots samples: the engine's own
// progress counters divided by wall-clock time. Decode takes precedence
// when its counter moves; prefill when only the prompt counter moves.
// Note: n_prompt_tokens grows with generated tokens on this build, so the
// phase must be read from which counter moves, not from pp < pt.
const processingSlot = s => (Array.isArray(s.slots) ? s.slots : []).find(x => x.is_processing) ?? null;
let prevSlot = null;
function rates(s) {
  const sl = processingSlot(s);
  if (!sl) { prevSlot = null; return null; }
  const nt = Array.isArray(sl.next_token) ? sl.next_token[0] : null;
  const cur = {
    task: sl.id_task,
    pp: sl.n_prompt_tokens_processed || 0,
    dec: nt?.n_decoded ?? 0,
    t: s.t,
  };
  let out = null;
  if (prevSlot && prevSlot.task === cur.task && cur.t > prevSlot.t) {
    const dt = (cur.t - prevSlot.t) / 1000;
    const ddec = cur.dec - prevSlot.dec, dpp = cur.pp - prevSlot.pp;
    if (ddec > 0) out = { decode: ddec / dt };
    else if (dpp > 0) out = { prefill: dpp / dt };
  }
  prevSlot = cur;
  return out;
}

const bar = (done, total, width = 20) => {
  if (!(total > 0)) return '';
  const f = Math.min(1, Math.max(0, done / total));
  const n = Math.round(f * width);
  return `[${'#'.repeat(n)}${'-'.repeat(width - n)}] ${String(Math.round(f * 100)).padStart(3)}%`;
};

function slotLines(s) {
  if (!Array.isArray(s.slots)) return [dim('slots: unavailable')];
  if (!s.slots.length) return [dim('slots: none')];
  return s.slots.map(sl => {
    const head = `slot ${sl.id ?? '?'}: ` + (sl.is_processing ? `task ${sl.id_task ?? '?'}` : dim('idle'));
    if (!sl.is_processing) return head;
    const nt = Array.isArray(sl.next_token) ? sl.next_token[0] : null;
    const dec = nt?.n_decoded ?? 0, rem = nt?.n_remain ?? 0;
    const pt = sl.n_prompt_tokens || 0, pp = sl.n_prompt_tokens_processed || 0;
    if (dec > 0) {
      const total = rem > 0 ? dec + rem : (sl.params?.n_predict ?? 0);
      return `${head}  decode  ${bar(dec, total)}  ${dec}${total ? `/${total}` : ''} tok`;
    }
    return `${head}  prefill ${bar(pp, pt)}  ${pp}/${pt} tok (cache ${sl.n_prompt_tokens_cache || 0})`;
  });
}

// Compact default: three short lines centred on tok/s. Sized for the small
// window ps5lm-watch.bat opens (mode con cols=60 lines=12).
function renderCompact(s, rate) {
  const ts = clock();
  const head = st => `PS5LM ${s.title ?? '-'} ${st} ${ts}`;
  const m = s.metrics;
  const stats = [
    m ? `queue ${m.processing ?? '?'}/${m.deferred ?? '?'}` : null,
    m && m.specDraft > 0 ? `spec ${((100 * (m.specAcc ?? 0)) / m.specDraft).toFixed(1)}%` : null,
    s.freeGiB !== null ? `/data ${s.freeGiB.toFixed(0)}G` : null,
  ].filter(Boolean).join('  ');
  if (!s.up) {
    const why = !s.mgrUp ? `console ${host} not responding`
      : s.title ? `${s.title} in sandbox but /health not ok`
      : 'no title running';
    const state = !s.mgrUp ? red('DOWN') : s.title ? yellow('unhealthy') : yellow('stopped');
    return [
      head(state),
      red(`  ${why}`),
      dim(`  retrying every ${intervalMs / 1000}s (Ctrl+C quits)`),
    ].join('\n');
  }
  const sl = processingSlot(s);
  if (!sl) {
    return [head(green('idle')), dim(`  ${stats}`)].join('\n');
  }
  const nt = Array.isArray(sl.next_token) ? sl.next_token[0] : null;
  const dec = nt?.n_decoded ?? 0, rem = nt?.n_remain ?? 0;
  const pt = sl.n_prompt_tokens || 0, pp = sl.n_prompt_tokens_processed || 0;
  const L = [head(yellow('serving'))];
  if (dec > 0) {
    const total = rem > 0 ? dec + rem : (sl.params?.n_predict ?? 0);
    L.push(`  decode  ${fmtRate(rate?.decode).padStart(7)} tok/s  ${dec}/${total} (${pct(dec, total)})`);
  } else {
    L.push(`  prefill ${fmtRate(rate?.prefill).padStart(7)} tok/s  ${pp}/${pt} (${pct(pp, pt)})`);
  }
  if (stats) L.push(dim(`  ${stats}`));
  return L.join('\n');
}

function renderFull(s, rate) {
  const L = [];
  L.push(`${dim('='.repeat(30))} PS5LM LIVE ${clock()} ${host} ${dim(`(${intervalMs / 1000}s poll, Ctrl+C quits)`)} ${dim('='.repeat(20))}`);
  if (!s.up) {
    const why = s.mgrUp
      ? (s.title ? `title ${s.title} in sandbox but /health not ok`
        : 'no PS5LM title running (start with: node ops/apr-ppr/prod.mjs start)')
      : `console/host ${host} not responding`;
    L.push(red(`server: DOWN - ${why}`));
    if (s.healthErr && !s.mgrUp) L.push(dim(`health: ${trunc(s.healthErr)} - retrying every ${intervalMs / 1000}s`));
  } else {
    L.push(`title: ${s.title ?? '(unknown)'}   server: ${green('OK')}   model: ${s.model ?? '-'}`);
    const m = s.metrics;
    if (m) {
      const busy = (m.processing ?? 0) > 0 || (m.deferred ?? 0) > 0;
      L.push(`requests: processing=${busy ? yellow(String(m.processing)) : m.processing} deferred=${m.deferred}`);
      L.push(`tokens:   prompt=${m.prompt}   predicted=${m.predicted}`);
      L.push(`speed:    prefill ${fmtRate(rate?.prefill)} tok/s   decode ${fmtRate(rate?.decode)} tok/s`);
      if (m.specDraft > 0) {
        L.push(`spec:     drafts=${m.specDraft} accepted=${m.specAcc} (${((100 * (m.specAcc ?? 0)) / m.specDraft).toFixed(1)}%)`);
      }
    }
    L.push(...slotLines(s));
  }
  if (s.verdict) L.push(`APR:      ${s.verdict}`);
  if (s.freeGiB !== null) L.push(`storage:  /data free ${s.freeGiB.toFixed(1)} GiB`);
  L.push(dim(`--- ${s.logName ?? 'log'} (last ${tailLines}) ---`));
  if (s.log !== null) {
    const lines = s.log.split(/\r\n|\r|\n/);
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    L.push(...lines.slice(-tailLines).map(l => trunc(l)));
  } else {
    L.push(dim(`(unavailable: ${trunc(s.logErr)})`));
  }
  return L.join('\n');
}

async function dashboardLoop() {
  for (;;) {
    try {
      const s = await sample();
      if (tty) process.stdout.write('\x1b[2J\x1b[H');
      console.log(full ? renderFull(s, rates(s)) : renderCompact(s, rates(s)));
      if (once || (deadline && Date.now() >= deadline)) break;
      await sleep(Math.max(100, intervalMs - (Date.now() - s.t)));
    } catch (e) {
      console.error(red(`watch error: ${e.message}`));
      if (once) break;
      await sleep(intervalMs);
    }
  }
}

async function followLoop() {
  let shown = null, beat = 0;
  console.log(dim(`streaming the PS5LM app log from ${host} - new lines only (Ctrl+C quits)`));
  for (;;) {
    let s;
    try {
      s = await sample();
    } catch (e) {
      console.error(red(`watch error: ${e.message}`));
      if (once) break;
      await sleep(intervalMs);
      continue;
    }
    const rate = rates(s);
    if (s.log !== null) {
      const lines = s.log.split(/\r\n|\r|\n/);
      while (lines.length && lines[lines.length - 1] === '') lines.pop();
      if (shown === null) {
        console.log(dim(`--- tailing /data/PS5LM/${s.logName}: last ${Math.min(tailLines, lines.length)} lines, then new lines only ---`));
        lines.slice(-tailLines).forEach(l => console.log(trunc(l)));
        shown = lines.length;
      } else if (lines.length < shown) {
        console.log(yellow(`--- ${s.logName} reset: ${shown} -> ${lines.length} lines ---`));
        shown = lines.length;
      }
      if (lines.length > shown) {
        lines.slice(shown).forEach(l => console.log(trunc(l)));
        shown = lines.length;
      }
    } else if (shown === null) {
      console.log(dim(`${s.logName ?? 'log'} unavailable: ${trunc(s.logErr)}`));
    }
    if (Date.now() - beat > 15000) {
      beat = Date.now();
      const m = s.metrics;
      const st = s.up
        ? `${green('up')} proc=${m?.processing ?? '?'} prompt=${m?.prompt ?? '?'} predicted=${m?.predicted ?? '?'}` +
          (rate ? ` (prefill ${fmtRate(rate.prefill)}/decode ${fmtRate(rate.decode)} tok/s)` : '')
        : red('down');
      console.log(dim(`[${clock()}] ${st}`));
    }
    if (once || (deadline && Date.now() >= deadline)) break;
    await sleep(intervalMs);
  }
}

if (follow) await followLoop();
else await dashboardLoop();
