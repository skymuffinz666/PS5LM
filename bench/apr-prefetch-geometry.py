"""Size APR's pre-merge next-layer prefetch banks for the packaged IQ2 target."""
from collections import Counter
import json
from pathlib import Path
import runpy
import struct
import sys


PAGE = 4096  # llama-model.cpp: PAGE_ALIGN
MIB = 1 << 20
PROJECTIONS = {'ffn_gate_exps', 'ffn_up_exps', 'ffn_down_exps'}


def request_sizes(build):
    # The first shard carries all 40 target layers and the separate MTP layer.
    shard = json.loads((build / 'shards.json').read_text())[0]
    path = build / 'src/models' / shard['file']
    if path.stat().st_size != shard['size']:
        raise ValueError('Incomplete model shard')
    with path.open('rb') as f:
        header = f.read(16 << 20)
    layout = runpy.run_path(str(Path(__file__).with_name('gguf-header-diff.py')))['layout']
    data, tensors, _ = layout(header)
    layers = [{} for _ in range(40)]
    ends = [pos for pos, _ in tensors[1:]] + [shard['size'] - data]
    for (pos, name), end in zip(tensors, ends, strict=True):
        if not name.startswith('blk.') or not name.endswith('_exps.weight'):
            continue
        _, layer, projection, _ = name.split('.')
        if int(layer) >= len(layers):
            continue
        # Validate the on-disk descriptor before treating the tensor extent
        # as contiguous experts. Each projection is a separate APR request.
        key = name.encode()
        desc = header.rindex(key, 0, data) + len(key)
        rank, _, _, count, _, offset = struct.unpack_from('<I3QIQ', header, desc)
        if rank != 3 or count != 256 or offset != pos or end <= pos or (end - pos) % count:
            raise ValueError(f'Unexpected IQ2 expert layout: {name}')
        width = (end - pos) // count
        sizes = set()
        for expert in range(count):
            start = data + pos + expert * width
            sizes.add(((start + width + PAGE - 1) // PAGE - start // PAGE) * PAGE)
        if len(sizes) != 1:
            raise ValueError(f'Variable request size: {name}')
        layers[int(layer)][projection] = sizes.pop()
    if any(set(layer) != PROJECTIONS for layer in layers):
        raise ValueError('Expected three streamed projections on each target layer')
    return Counter(sum(layer.values()) for layer in layers)


if __name__ == '__main__':
    sizes = request_sizes(Path(sys.argv[1]))
    print('Aligned bytes per expert -> layer count:', dict(sorted(sizes.items())))
    # prefetch_ranges_locked() caps the requests before combining adjacent spans.
    for k, banks, mib in [(12, 4, 36), (24, 2, 52)]:
        capacity = mib * MIB // banks
        fits = sum(n for size, n in sizes.items() if k * size <= capacity)
        print(f'K={k}, {banks} x {capacity / MIB:g} MiB: '
              f'{min(sizes) * k / MIB:.2f}-{max(sizes) * k / MIB:.2f} MiB, '
              f'all K fit on {fits}/{sum(sizes.values())} layers')
