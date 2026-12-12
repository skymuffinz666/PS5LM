#!/bin/bash
# Which SDK module exports sceKernelApr* / sceAmpr*?
sdk=/home/skylar/PS5LM/.deps/native-ci-src/PS5_Vulkan/.deps/native/ps5-payload-sdk
nm=/usr/lib/llvm-19/bin/llvm-nm
echo "== SDK lib dir (kernel/ampr/apr related) =="
ls "$sdk/target/lib/" | grep -i -e kernel -e ampr -e apr
echo "== libkernel.so APR exports =="
"$nm" -D "$sdk/target/lib/libkernel.so" 2>/dev/null | grep -i apr | head -12
echo "== which SDK .so exports sceKernelApr =="
for f in "$sdk/target/lib/"*.so; do
  if "$nm" -D "$f" 2>/dev/null | grep -q sceKernelApr; then echo "EXPORTS: $f"; fi
done
echo "== which SDK .so exports sceAmpr =="
for f in "$sdk/target/lib/"*.so; do
  if "$nm" -D "$f" 2>/dev/null | grep -q sceAmpr; then echo "EXPORTS: $f"; fi
done
echo "== bundled libc.prx in title: does it export Apr symbols? =="
libcprx=/home/skylar/PS5LM/build/app-ps5/title/PPSA99575/sce_module/libc.prx
"$nm" -D "$libcprx" 2>/dev/null | grep -i apr | head -8
echo "== stub libSceAmpr.so exports (build-time stub) =="
"$nm" -D /home/skylar/PS5LM/build/app-ps5/stubs/libSceAmpr.so 2>/dev/null | grep -i -e T -e i | head -12
