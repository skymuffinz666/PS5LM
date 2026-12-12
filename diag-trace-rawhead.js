const fs = require('fs');
const buf = fs.readFileSync('D:/AIProjects/PS5LM/bench/moe-cold-trace.bin');
// walk records from header end (416), print first 95: il, nu, ni, first 6 ids
let off = 416;
for (let i = 0; i < 95 && off + 12 <= buf.length; i++) {
  const il = buf.readInt32LE(off), nu = buf.readInt32LE(off + 4), ni = buf.readInt32LE(off + 8);
  const ids = [];
  for (let k = 0; k < Math.min(ni, 6); k++) ids.push(buf.readInt32LE(off + 12 + 4 * k));
  console.log(`rec ${String(i).padStart(3)} @${off}: il=${String(il).padStart(2)} nu=${nu} ni=${String(ni).padStart(4)} ids=[${ids.join(',')}${ni > 6 ? ',...' : ''}]`);
  off += 12 + 4 * ni;
}
