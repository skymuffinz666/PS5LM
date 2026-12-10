// gguf-inspect.js <file.gguf> — parse GGUF v3 header, print metadata + tensor inventory
const fs = require('fs');
const path = process.argv[2];
const fd = fs.openSync(path, 'r');
const fileSize = fs.fstatSync(fd).size;
const HDIM = Math.min(fileSize, 64 * 1024 * 1024);
const buf = Buffer.alloc(HDIM);
fs.readSync(fd, buf, 0, HDIM, 0);
fs.closeSync(fd);

if (buf.toString('latin1', 0, 4) !== 'GGUF') throw new Error('not a GGUF file');
const version = buf.readUInt32LE(4);
let off = 8;
const u8 = () => buf.readUInt8(off++);
const i32 = () => { const v = buf.readInt32LE(off); off += 4; return v; };
const u32 = () => { const v = buf.readUInt32LE(off); off += 4; return v; };
const u64 = () => { const v = Number(buf.readBigUInt64LE(off)); off += 8; return v; };
const i64 = () => { const v = Number(buf.readBigInt64LE(off)); off += 8; return v; };
const f32 = () => { const v = buf.readFloatLE(off); off += 4; return v; };
const f64 = () => { const v = buf.readDoubleLE(off); off += 8; return v; };
const str = () => { const n = u64(); const s = buf.toString('utf8', off, off + n); off += n; return s; };
const TYPE_SIZES = { 0:1, 1:1, 2:2, 3:2, 4:4, 5:4, 6:4, 7:1, 10:8, 11:8, 12:8 };
function val(t) {
  switch (t) {
    case 0: case 1: return u8();
    case 2: case 3: { const v = buf.readInt16LE(off); off += 2; return v; }
    case 4: case 5: return i32();
    case 6: return f32();
    case 7: return u8() !== 0;
    case 8: return str();
    case 9: { const et = u32(); const n = u64(); const a = []; const show = Math.min(n, 64); for (let i = 0; i < show; i++) a.push(val(et)); for (let i = show; i < n; i++) val(et); if (n > 64) a.push('...(' + n + ')'); return a; }
    case 10: return u64();
    case 11: return i64();
    case 12: return f64();
    default: throw new Error('unknown type ' + t + ' at ' + off);
  }
}
const nTensor = u64();
const nKv = u64();
console.log('version:', version, '| tensors:', nTensor, '| kv pairs:', nKv, '| file size:', fileSize);
console.log('--- metadata ---');
for (let i = 0; i < nKv; i++) {
  const k = str(); const t = u32(); const v = val(t);
  const s = Array.isArray(v) ? JSON.stringify(v) : String(v);
  if (/arch|block_count|embedding|head|layer|vocab|expert|context|attention|split|file_type|name|version|quant|indexer|nextn|mtp|ratio|recurrent|kpool/i.test(k)) {
    console.log(k, '=', s.length > 220 ? s.slice(0, 220) + '...' : s);
  }
}
console.log('--- tensors (' + nTensor + ') ---');
let totalBytes = 0; const byPrefix = {};
const TNAME = { 0:'F32',1:'F16',2:'Q4_0',3:'Q4_1',7:'Q8_0',8:'Q5_0',9:'Q5_1',6:'Q3_K',10:'Q4_K',11:'Q5_K',12:'Q6_K',13:'IQ2_XXS',14:'IQ2_XS',15:'IQ3_XXS',16:'IQ1_S',21:'BF16',30:'Q8_0',34:'IQ2_XXS',39:'Q8_0',40:'BF16' };
for (let i = 0; i < nTensor; i++) {
  const name = str();
  const nd = u32(); const dims = []; for (let d = 0; d < nd; d++) dims.push(u64());
  const t = u32(); const o = u64();
  const elems = dims.reduce((a, b) => a * b, 1);
  const sz = TYPE_SIZES[t] ? elems * TYPE_SIZES[t] : elems; // quantized: approx
  const end = o + (TYPE_SIZES[t] ? elems * TYPE_SIZES[t] : 0);
  if (end > totalBytes) totalBytes = end;
  const prefix = name.split('.').slice(0, 2).join('.');
  if (!byPrefix[prefix]) byPrefix[prefix] = { n: 0, names: [] };
  byPrefix[prefix].n++;
  if (byPrefix[prefix].names.length < 12) byPrefix[prefix].names.push(name + ' [' + dims.join('x') + '] t' + t);
}
for (const p of Object.keys(byPrefix).sort()) {
  const g = byPrefix[p];
  console.log(p + ': ' + g.n + ' tensors');
  for (const n of g.names) console.log('   ' + n);
}
console.log('max tensor end offset (approx, quant sizes are estimates):', totalBytes);
