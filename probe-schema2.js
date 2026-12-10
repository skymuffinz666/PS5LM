const fs = require('fs');
const path = 'C:/Users/skyla/AppData/Roaming/npm/node_modules/@opencode/cli/bin/opencode.exe';
const buf = fs.readFileSync(path);
function all(needle, max, span) {
  const hits = [];
  let i = 0;
  const n = Buffer.from(needle);
  while (hits.length < max) {
    i = buf.indexOf(n, i);
    if (i < 0) break;
    hits.push(buf.slice(Math.max(0, i - (span||200)), i + (span||200)).toString('utf8').replace(/[^\x20-\x7e]/g, '.'));
    i += n.length;
  }
  return hits;
}
// find modalities near "image"
for (const h of all('modalities', 40, 250)) {
  if (/image/.test(h)) console.log('---\n', h, '\n');
}
console.log('===== supportsImage-ish helpers =====');
for (const h of all('.image?', 5, 200)) console.log('---\n', h);