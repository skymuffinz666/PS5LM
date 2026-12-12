'use strict';
// k5 gate verdict: read bench JSONs, compare vs k1/k1rev/k4 baselines, apply criteria.
// Criteria (user, no-regression): reg PASS + fresh-hot >= 31.5 (ideally >=32.7) + warm >= 38.5 + prefill >= 82.
const fs = require('fs');
const DIR = 'D:/AIProjects/PS5LM';
function readJson(p) { try { return JSON.parse(fs.readFileSync(DIR + '/' + p, 'utf8')); } catch { return null; } }

const batt = readJson('bench/battery-159-k5.json');
const fresh = readJson('bench/bench-depth-screen-k5.json');
const warm = readJson('bench/bench-depth-screen-k5-warm.json');

const BASE = {
  k1:    { prefill: 82.4, cold: 25.3, hot: 29.8, warm: 38.8, reg: 'PASS' },
  k1rev: { prefill: 82.75, cold: 25.4, hot: 32.65, warm: 33.5, reg: 'PASS' },
  k4:    { prefill: 83.6, cold: 26.2, hot: 32.3, warm: 32.1, reg: 'FAIL(tools=null)' },
};

const out = { ts: new Date().toISOString() };
const missing = [];

// --- reg ---
let regPass = false;
if (batt && batt.reg) {
  const r = batt.reg;
  regPass = (r.c391 === '391' && r.tools === 'get_weather' && /red/i.test(String(r.vision)));
  out.reg = { c391: r.c391, tools: r.tools, vision: String(r.vision).slice(0, 40), status: r.status, computed_pass: regPass };
} else { missing.push('battery-159-k5.json (reg)'); }

// --- prefill ---
let prefill = null;
if (batt && batt.prefill) { prefill = batt.prefill.prefill_tok_s; out.prefill = batt.prefill; }
else { missing.push('battery-159-k5.json (prefill)'); }

// --- fresh cold/hot ---
let freshCold = null, freshHot = null;
if (fresh && fresh.samples) {
  const c = fresh.samples.find((s) => s.sample === 'cold');
  const h = fresh.samples.find((s) => s.sample === 'hot');
  freshCold = c ? c.decode_tok_s : null; freshHot = h ? h.decode_tok_s : null;
  out.fresh = { cold: freshCold, hot: freshHot, cold_cache_n: c ? c.cached_n : null, hot_cache_n: h ? h.cached_n : null, avg: fresh.avg };
} else { missing.push('bench-depth-screen-k5.json'); }

// --- warm ---
let warmAvg = null;
if (warm && warm.avg != null) { warmAvg = warm.avg; out.warm = { avg: warmAvg, samples: (warm.samples || []).map((s) => ({ sample: s.sample, decode: s.decode_tok_s, cache_n: s.cached_n })) }; }
else { missing.push('bench-depth-screen-k5-warm.json'); }

// --- comparison table ---
const fmt = (v, d = 1) => (v == null ? '  --  ' : v.toFixed(d).padStart(5));
console.log('================ k5 GATE VERDICT ================');
console.log('metric          k5      k1      k1rev    k4      crit');
console.log('reg             ' + (regPass ? 'PASS   ' : 'FAIL   ') + 'PASS    PASS     FAIL');
console.log('prefill tok/s   ' + fmt(prefill) + '   ' + fmt(BASE.k1.prefill) + '   ' + fmt(BASE.k1rev.prefill) + '   ' + fmt(BASE.k4.prefill) + '   >=82.0');
console.log('fresh cold      ' + fmt(freshCold) + '   ' + fmt(BASE.k1.cold) + '   ' + fmt(BASE.k1rev.cold) + '   ' + fmt(BASE.k4.cold) + '   (no-reg)');
console.log('fresh hot       ' + fmt(freshHot) + '   ' + fmt(BASE.k1.hot) + '   ' + fmt(BASE.k1rev.hot) + '   ' + fmt(BASE.k4.hot) + '   >=31.5');
console.log('warm avg        ' + fmt(warmAvg) + '   ' + fmt(BASE.k1.warm) + '   ' + fmt(BASE.k1rev.warm) + '   ' + fmt(BASE.k4.warm) + '   >=38.5');
console.log('==================================================');

// --- criteria evaluation ---
const checks = {
  reg_pass: regPass,
  prefill_ge_82: prefill != null && prefill >= 82.0,
  fresh_hot_ge_31_5: freshHot != null && freshHot >= 31.5,
  fresh_hot_ge_32_7_ideal: freshHot != null && freshHot >= 32.7,
  warm_ge_38_5: warmAvg != null && warmAvg >= 38.5,
  // no-regression guards (vs k1, allow noise)
  no_regress_prefill: prefill != null && prefill >= 81.9,
  no_regress_cold: freshCold != null && freshCold >= 24.3,
};
out.checks = checks;
const hardPass = checks.reg_pass && checks.prefill_ge_82 && checks.fresh_hot_ge_31_5 && checks.warm_ge_38_5;
const noRegress = checks.no_regress_prefill && checks.no_regress_cold && checks.reg_pass;
out.verdict = hardPass && noRegress ? 'ADOPT' : (missing.length ? 'INCONCLUSIVE(missing data)' : 'REJECT');
out.missing = missing;

console.log('\ncriteria:');
for (const [k, v] of Object.entries(checks)) console.log(`  ${v ? 'PASS' : 'FAIL'}  ${k}`);
console.log(`\nHARD (reg+prefill>=82+fresh-hot>=31.5+warm>=38.5): ${hardPass ? 'PASS' : 'FAIL'}`);
console.log(`NO-REGRESSION (prefill/cold vs k1 + reg): ${noRegress ? 'PASS' : 'FAIL'}`);
console.log(`\nSUGGESTED VERDICT: ${out.verdict}`);
if (missing.length) console.log('missing: ' + missing.join(', '));
if (freshHot != null) console.log(`fresh-hot ideal (>=32.7): ${checks.fresh_hot_ge_32_7_ideal ? 'MET' : 'not met'}`);

fs.writeFileSync(DIR + '/bench/verdict-k5.json', JSON.stringify(out, null, 1));
console.log('\n-> bench/verdict-k5.json');