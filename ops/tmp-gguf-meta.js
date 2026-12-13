// tmp-gguf-meta.js - print the metadata KV pairs of a GGUF file (header +
// metadata section only). Usage: node ops/tmp-gguf-meta.js <file.gguf>
// Confirms the DFlash2 drafter carries what this fork's speculative.cpp
// requires (architecture "dflash", dflash.block_size, candidate selector).
import fs from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) { console.error('usage: tmp-gguf-meta.js <file.gguf>'); process.exit(1); }

const fd = fs.openSync(file, 'r');
const WINDOW = 16 << 20; // metadata (incl. the vocab array) fits well under 16 MiB
const head = Buffer.alloc(WINDOW);
const headLen = fs.readSync(fd, head, 0, head.length, 0);
const buf = head.subarray(0, headLen);
fs.closeSync(fd);

let pos = 0;
function readU32() { const v = buf.readUInt32LE(pos); pos += 4; return v; }
function readU64() { const v = Number(buf.readBigUInt64LE(pos)); pos += 8; return v; }
function readString() {
  const len = readU64();
  const s = buf.toString('utf8', pos, pos + len);
  pos += len;
  return s;
}
function readValue(type) {
  if (type === 8) return JSON.stringify(readString());
  if (type === 9) {
    const et = readU32(), len = readU64(), items = [];
    for (let i = 0; i < len; i++) items.push(readValue(et));
    return JSON.stringify(items);
  }
  if (type === 7) { const v = buf[pos]; pos += 1; return v ? 'true' : 'false'; }
  if (type === 6) { const v = buf.readFloatLE(pos); pos += 4; return String(v); }
  if (type === 4) { const v = buf.readUInt32LE(pos); pos += 4; return String(v); }
  if (type === 5) { const v = buf.readInt32LE(pos); pos += 4; return String(v); }
  if (type === 12) { const v = buf.readDoubleLE(pos); pos += 8; return String(v); }
  if (type === 10) { const v = buf.readBigUInt64LE(pos); pos += 8; return v.toString(); }
  if (type === 11) { const v = buf.readBigInt64LE(pos); pos += 8; return v.toString(); }
  if (type === 2) { const v = buf.readUInt16LE(pos); pos += 2; return String(v); }
  if (type === 3) { const v = buf.readInt16LE(pos); pos += 2; return String(v); }
  if (type === 0) { const v = buf[pos]; pos += 1; return String(v); }
  if (type === 1) { const v = buf.readInt8(pos); pos += 1; return String(v); }
  throw Error(`bad type ${type} at ${pos - 1}`);
}

const magic = buf.toString('utf8', 0, 4); pos = 4;
const version = readU32();
const tensorCount = readU64();
const kvCount = readU64();
console.log(`${file}: magic=${magic} version=${version} tensors=${tensorCount} kv=${kvCount}`);
if (magic !== 'GGUF' || version > 3) { console.log('unsupported header'); process.exit(1); }

for (let i = 0; i < kvCount; i++) {
  const key = readString();
  const type = readU32();
  let value;
  try { value = readValue(type); } catch (e) { console.log(`${key}: <parse error: ${e.message}>`); break; }
  const shown = value.length > 300 ? value.slice(0, 300) + `... (${value.length} chars)` : value;
  console.log(`${key} = ${shown}`);
  if (pos >= buf.length - 64) { console.log('... metadata extends past the 16 MiB window'); break; }
}
