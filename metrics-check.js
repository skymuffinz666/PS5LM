const { execSync } = require('child_process');
function specMetrics(tag) {
  const out = execSync("curl.exe --noproxy '*' -s --max-time 10 http://192.168.1.44:8081/metrics", { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = out.split('\n').filter(l => /spec|draft|accept|ngram/i.test(l) && !l.startsWith('#'));
  console.log(`--- ${tag} ---`);
  if (!lines.length) console.log('(no speculative/draft metric lines)');
  for (const l of lines.slice(0, 25)) console.log(l);
}
specMetrics('BEFORE');
