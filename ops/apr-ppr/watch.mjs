// Live PS5LM monitor: watch llama activity on the console in real time.
// Read-only; it never interrupts inference. Launched by ps5lm-watch.bat.
//
// usage: node ops/apr-ppr/watch.mjs [options]
//   --host IP      console/inference host (default $PS5_HOST or 192.168.1.44)
//   --interval MS  poll period (default 2000)
//   --tail N       log lines kept in the view (default 25)
//   --log NAME     tail a specific file in /data/PS5LM (e.g. apr-llama.log)
//   --once         print one sample and exit
//   --follow       append-only: stream new log lines (no screen redraws)
//   --for MS       stop after this long (default: run until Ctrl+C)
//
// The dashboard shows the active title, health, request counters, per-slot
// prefill/decode progress, cumulative token rates, ngram speculation
// acceptance, the APR verdict, /data free space and the app.log tail.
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
const clock = () => new Date().toTimeString().slice(0, 8);
const trunc = (s, n = 158) => (s.length > n ? `${s.slice(0, n - 3)}...` : s);
const num = v => { const x = +v; return Number.isFinite(x) ? x : null; };
const rateStr = v => (v === null ? '      -    ' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}/s`);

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

// Cumulative counters -> per-second rates over the polling window. A restart
// (counters going backwards) resets the baseline and shows '-' for one tick.
let prev = null;
function rates(s) {
  const m = s.metrics;
  if (!m || m.prompt === null || m.predicted === null) { prev = null; return null; }
  let out = null;
  if (prev) {
    const dt = (s.t - prev.t) / 1000;
    const d = (a, b) => (b >= a ? (b - a) / dt : null);
    out = { prompt: d(prev.prompt, m.prompt), predicted: d(prev.predicted, m.predicted) };
  }
  prev = { t: s.t, prompt: m.prompt, predicted: m.predicted };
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
    const pt = sl.n_prompt_tokens || 0, pp = sl.n_prompt_tokens_processed || 0;
    if (pt > 0 && pp < pt) {
      return `${head}  prefill ${bar(pp, pt)}  ${pp}/${pt} tok (cache ${sl.n_prompt_tokens_cache || 0})`;
    }
    const nt = Array.isArray(sl.next_token) ? sl.next_token[0] : null;
    const dec = nt?.n_decoded ?? 0, rem = nt?.n_remain ?? 0;
    const total = rem > 0 ? dec + rem : (sl.params?.n_predict ?? 0);
    return `${head}  decode  ${bar(dec, total)}  ${dec}${total ? `/${total}` : ''} tok`;
  });
}

function render(s, rate) {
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
      L.push(`tokens:   prompt=${m.prompt} ${rateStr(rate?.prompt ?? null)}   predicted=${m.predicted} ${rateStr(rate?.predicted ?? null)}`);
      if (m.specDraft > 0) {
        L.push(`spec:     ngram drafts=${m.specDraft} accepted=${m.specAcc} (${((100 * (m.specAcc ?? 0)) / m.specDraft).toFixed(1)}%)`);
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
      console.log(render(s, rates(s)));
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
          (rate ? ` (${(rate.prompt ?? 0).toFixed(1)}/${(rate.predicted ?? 0).toFixed(1)} tok/s)` : '')
        : red('down');
      console.log(dim(`[${clock()}] ${st}`));
    }
    if (once || (deadline && Date.now() >= deadline)) break;
    await sleep(intervalMs);
  }
}

if (follow) await followLoop();
else await dashboardLoop();
