const fs = require('fs');
const path = 'C:/Users/skyla/AppData/Roaming/npm/node_modules/@opencode/cli/bin/opencode.exe';
const buf = fs.readFileSync(path);
console.log('binary size:', (buf.length / 1048576).toFixed(1), 'MiB');
function ctx(needle, count) {
  const hits = [];
  let i = 0;
  const n = Buffer.from(needle);
  while (hits.length < (count || 3)) {
    i = buf.indexOf(n, i);
    if (i < 0) break;
    hits.push(buf.slice(Math.max(0, i - 90), i + 130).toString('utf8').replace(/[^\x20-\x7e]/g, '.'));
    i += n.length;
  }
  console.log(`\n=== "${needle}" (${hits.length}${hits.length >= (count||3) ? '+' : ''} hits) ===`);
  for (const h of hits) console.log('  ', h);
}
ctx('"attachment"', 4);
ctx('modalities', 4);
ctx('image_url', 3);