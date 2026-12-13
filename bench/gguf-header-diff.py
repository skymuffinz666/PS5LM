#!/usr/bin/env python3
"""Compare two APR build directories, including tokenizer bytes and tensor offsets."""
import hashlib
import io
import json
from pathlib import Path
import re
import sys


def layout(header):
    # GGUF v3, little endian. Bound reads to a prefix, not an entire 12 GB file.
    f = io.BytesIO(header)

    def uint(n):
        raw = f.read(n)
        if len(raw) != n:
            raise ValueError('Incomplete GGUF header')
        return int.from_bytes(raw, 'little')

    def string():
        n = uint(8)
        if n > len(header) - f.tell():
            raise ValueError('Invalid GGUF string length')
        return f.read(n)

    if f.read(4) != b'GGUF' or uint(4) != 3:
        raise ValueError('Expected GGUF v3')
    nt, nk = uint(8), uint(8)
    alignment = 32
    widths = {0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8}
    for _ in range(nk):
        key, kind = string(), uint(4)
        if key == b'general.alignment' and kind == 4:
            alignment = uint(4)
            continue
        count = 1
        if kind == 9:
            kind, count = uint(4), uint(8)
        if kind == 8:
            for _ in range(count):
                string()
        else:
            f.seek(count * widths[kind], 1)
    tensors = []
    for _ in range(nt):
        name, rank = string().decode(), uint(4)
        if not 1 <= rank <= 4:
            raise ValueError(f'Bad rank: {name}')
        f.seek(8 * rank + 4, 1)  # uint64 dimensions, uint32 ggml_type
        tensors.append((uint(8), name))
    start = (f.tell() + alignment - 1) // alignment * alignment
    if start > len(header) or not tensors or min(tensors)[0] != 0:
        raise ValueError('Invalid or oversized GGUF header')
    return start, sorted(tensors), nk


def compare(base, candidate):
    if (base / 'src/apr-args.txt').read_bytes() != (candidate / 'src/apr-args.txt').read_bytes():
        raise ValueError('Packaged arguments differ')
    manifests = [json.loads((p / 'shards.json').read_text()) for p in (base, candidate)]
    for a, b in zip(*manifests, strict=True):
        if (a['file'], a['size']) != (b['file'], b['size']):
            raise ValueError('Shard names or lengths differ')
        paths = [p / 'src/models' / a['file'] for p in (base, candidate)]
        if any(p.stat().st_size != a['size'] for p in paths):
            raise ValueError('Shard length mismatch')
        with paths[0].open('rb') as old, paths[1].open('rb') as new:
            prefix = old.read(16 << 20)
            start, tensors, nk = layout(prefix)
            if prefix[:start] != new.read(start):
                raise ValueError(f"Metadata or tensor layout differs: {a['file']}")
            print(a['file'], 'identical header:', start, 'bytes,', nk, 'fields,', len(tensors), 'tensors')
            if a['sha256'] == b['sha256']:
                print('  identical shard SHA-256 in manifests:', a['sha256'])
                continue
            old.seek(start)
            changed = []
            ends = [pos for pos, _ in tensors[1:]] + [a['size'] - start]
            for (pos, name), end in zip(tensors, ends):
                if end <= pos:
                    raise ValueError(f'Invalid tensor extent: {name}')
                different = False
                for offset in range(pos, end, 4 << 20):
                    n = min(end - offset, 4 << 20)
                    different |= old.read(n) != new.read(n)
                if different:
                    changed.append(name)
            print('  metadata SHA-256:', hashlib.sha256(prefix[:start]).hexdigest())
            print('  changed tensor spans:', len(changed))
            print('  changed blocks:', sorted({int(m[1]) for name in changed if (m := re.match(r'blk\.(\d+)\.', name))}))
            print('  other changes:', [name for name in changed if not name.startswith('blk.')])
            print('  NextN names:', sum('.nextn.' in name for _, name in tensors))


if __name__ == '__main__':
    compare(*map(Path, sys.argv[1:]))
