#!/usr/bin/env bash
set -e
cd /home/skylar/ps5lm-tools/ppr-probe || exit 1
echo '=== extract raw encrypted naps_meta_18.dat from donor SI ==='
python3 - <<'PY'
import struct
data = open('donor.pkg','rb').read()
si_off = 0xf0000
si = data[si_off:]
i = si.find(b'PK\x03\x04')
# walk to the naps_meta_18.dat member
pos=0
while True:
    i = si.find(b'PK\x03\x04', pos)
    if i<0: break
    nlen = struct.unpack_from('<H', si, i+26)[0]
    elen = struct.unpack_from('<H', si, i+28)[0]
    csize = struct.unpack_from('<I', si, i+18)[0]
    name = si[i+30:i+30+nlen].decode('latin1')
    if name == 'common/etc/naps_meta_18.dat':
        body = i+30+nlen+elen
        open('m18.enc','wb').write(si[body:body+csize])
        print(f'extracted {name}: off={body} csize={csize}')
        break
    pos = i+4
PY
ls -la m18.enc
echo
echo '=== C diagnostic: decrypt with ppr M18 keys + dump TLV ==='
cat > m18diag.c <<'C'
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include "crypto.h"
static const uint8_t M18_DATA_KEY[16]  = { 0x02,0x2D,0xCA,0xF6,0xD1,0x11,0xE5,0x8F,0x25,0x93,0x6E,0xF5,0x46,0x93,0x45,0xAB };
static const uint8_t M18_TWEAK_KEY[16] = { 0xAD,0xAC,0x16,0x37,0x60,0xDA,0x51,0x46,0x98,0xC2,0x45,0xAB,0x4C,0x9C,0x42,0x6C };
static const uint8_t M18_TWEAK_VAL[16] = { 0x3C,0xBA,0x10,0x7D, 0,0,0,0, 0,0,0,0, 0,0,0,0 };
int main(int argc,char**argv){
    static uint8_t enc[1<<20], plain[1<<20];
    FILE*f=fopen(argv[1],"rb"); size_t n=fread(enc,1,sizeof enc,f); fclose(f);
    ppr_xts_ctx ctx; ppr_xts_init(&ctx,M18_DATA_KEY,M18_TWEAK_KEY);
    ppr_xts_decrypt(&ctx,M18_TWEAK_VAL,enc,plain,n);
    printf("decrypted %zu bytes; first 48:\n", n);
    for(int i=0;i<48&&i<(int)n;i++) printf("%02x ",plain[i]); printf("\n");
    printf("TLV records:\n");
    size_t o=0; int rc=0;
    while(o+16<=n){
        char tag[5]={plain[o+3],plain[o+2],plain[o+1],plain[o+0],0};
        uint8_t ver=plain[o+4]; uint64_t len=0; memcpy(&len,plain+o+8,8);
        printf("  [%d] tag='%s' ver=%u len=%llu\n", rc++, tag, ver, (unsigned long long)len);
        if(len>1<<20){printf("  (implausible len - likely key mismatch/garbage)\n");break;}
        o+=16+len;
    }
    printf("consumed %zu of %zu\n", o, n);
    return 0;
}
C
gcc -O2 -std=c11 -maes -msse4.2 -I/home/skylar/PS5LM/tools/pprpack -o m18diag m18diag.c /home/skylar/PS5LM/tools/pprpack/crypto.c 2>&1 | head
./m18diag m18.enc
