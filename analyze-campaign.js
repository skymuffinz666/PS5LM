'use strict';
// Summarize campaign-results.csv: comparison table + deltas vs base.
const fs = require('fs');
const raw = fs.readFileSync('D:/AIProjects/PS5LM/campaign-results.csv', 'utf8').trim();

function parseCsv(text) {
  const rows = []; let row = [], cur = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const rows = parseCsv(raw);
const hdr = rows[0];
const objs = rows.slice(1).map((r) => Object.fromEntries(hdr.map((h, i) => [h, r[i] ?? ''])));
const num = (x) => (x === '' || x === undefined ? null : parseFloat(x));
const base = objs.find((o) => o.name === 'base');
const show = objs.filter((o) => o.name !== 'prev-session');

const cols = ['name', 'status', 'confirmed', 'cont', 'prose', 'dProse', 'code', 'dCode', 'prefill', 'dPre', 'accP', 'accC', 'shK', 'shRec', 'cover', 'copy_ms', 'fills'];
const pad = (s, n) => String(s ?? '').padEnd(n);
console.log(cols.map((c, i) => pad(c, i === 0 ? 10 : 7)).join(''));
console.log('-'.repeat(100));
for (const o of show) {
  const p = num(o.prose_tok_s), c = num(o.code_tok_s), pf = num(o.prefill_tok_s);
  const d = (v, b) => (v == null || b == null || b === 0 ? '' : ((v - b >= 0 ? '+' : '') + (100 * (v - b) / b).toFixed(1) + '%'));
  console.log([
    pad(o.name, 10), pad(o.status, 7), pad(o.confirmed || '-', 7), pad(o.contended || '-', 4),
    pad(p, 7), pad(base ? d(p, num(base.prose_tok_s)) : '', 7),
    pad(c, 7), pad(base ? d(c, num(base.code_tok_s)) : '', 7),
    pad(pf, 7), pad(base ? d(pf, num(base.prefill_tok_s)) : '', 7),
    pad(o.prose_accept_pct, 7), pad(o.code_accept_pct, 7),
    pad(o.live_shadow_k, 7), pad(o.live_recall, 7), pad(o.live_full_cover, 7),
    pad(o.copy_ms, 7), pad(o.fills_per_copy, 7),
  ].join(''));
}
console.log('\nfull rows with all telemetry:');
for (const o of show) {
  console.log(`-- ${o.name} (${o.status}${o.note ? ': ' + o.note : ''})`);
  const interesting = Object.entries(o).filter(([k, v]) => v !== '' && !['name', 'status', 'env', 'note'].includes(k));
  console.log('   ' + interesting.map(([k, v]) => `${k}=${v}`).join(' '));
}
