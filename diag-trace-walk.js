const fs = require('fs');
const buf = fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin');
function dumpI32(at, n, label) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(buf.readInt32LE(at + 4 * i));
  console.log(`${label} @${at}:`, out.join(','));
}
dumpI32(416, 40, 'rec0 region');
// walk records carefully, print each until il>40 or ni%8!=0, max 400
let off = 416, count = 0;
while (off + 12 <= buf.length && count < 400) {
  const il = buf.readInt32LE(off), nu = buf.readInt32LE(off + 4), ni = buf.readInt32LE(off + 8);
  if (il < 0 || il > 40 || nu < 0 || nu > 300 || ni < 0 || ni > 8192 || ni % 8 !== 0 || off + 12 + 4 * ni > buf.length) {
    console.log(`ANOMALY at record ${count} off=${off}: il=${il} nu=${nu} ni=${ni}`);
    dumpI32(off, 24, '  context');
    break;
  }
  off += 12 + 4 * ni;
  count++;
}
console.log(`clean records: ${count}, off now ${off}`);
if (count >= 400) console.log('(hit print limit)');
// also dump a window near the end
dumpI32(buf.length - 96, 24, 'tail');
