const p = require('D:/AIProjects/PS5LM/props-ngram.json');
const s = JSON.stringify(p);
const re = /"speculative[^"]*":("[^"]*"|\{[^}]*\}|"none")/g;
let m; const found = [];
while ((m = re.exec(s)) !== null) found.push(m[0]);
console.log('n_ctx:', p.default_generation_settings.n_ctx);
console.log('speculative fields:', found.length ? found.join(' | ') : 'none found in /props');
const params = p.default_generation_settings && p.default_generation_settings.params;
if (params) {
  for (const k of Object.keys(params)) if (/spec/i.test(k)) console.log('param:', k, '=', JSON.stringify(params[k]));
}
