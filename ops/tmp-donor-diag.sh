#!/usr/bin/env bash
cd /home/skylar/ps5lm-tools/ppr-probe || exit 1
echo '=== python crypto availability ==='
python3 -c "import Crypto; print('pycryptodome', Crypto.__version__)" 2>&1 | head -1
python3 -c "import cryptography; print('cryptography', cryptography.__version__)" 2>&1 | head -1
echo
echo '=== parse donor.pkg structure (FIH->PFS/CNT/SI) + dump naps_meta_18 TLV ==='
python3 - <<'PY'
import struct, sys
data = open('donor.pkg','rb').read()
print('pkg size', len(data))
# FIH header (little-endian fields)
assert data[:4] == b'\x7fFIH', data[:4]
pfs_off = struct.unpack_from('<Q', data, 0x10)[0]
pfs_sz  = struct.unpack_from('<Q', data, 0x18)[0]
cnt_off = struct.unpack_from('<Q', data, 0x58)[0]
cnt_sz  = struct.unpack_from('<Q', data, 0xA0)[0]
print(f'pfs_off={pfs_off:#x} pfs_sz={pfs_sz:#x} cnt_off={cnt_off:#x} cnt_sz={cnt_sz:#x}')
si_off = cnt_off + cnt_sz
print(f'si_off={si_off:#x} si_len={len(data)-si_off}')
# SI is a STORED zip. Find local file header signature PK\x03\x04
si = data[si_off:]
import re
# list zip members by scanning for local headers
pos = 0
members = {}
while True:
    i = si.find(b'PK\x03\x04', pos)
    if i < 0: break
    # local header: sig(4) ver(2) flag(2) method(2) time(2) date(2) crc(4) csize(4) usize(4) nlen(2) elen(2)
    nlen = struct.unpack_from('<H', si, i+26)[0]
    elen = struct.unpack_from('<H', si, i+28)[0]
    csize = struct.unpack_from('<I', si, i+18)[0]
    name = si[i+30:i+30+nlen].decode('latin1')
    body_off = i+30+nlen+elen
    members[name] = (body_off, csize)
    pos = i+4
print('SI zip members:')
for n,(o,c) in members.items():
    print(f'  {n}  off={o} csize={c}')
PY
echo
echo '=== is there an FTP server on the console? (kstuff rec order mentions ftpsrv) ==='
echo '(checked separately via network)'
