#!/bin/bash
# Inspect the PS5 Payload SDK for Apr (file-resolution) API surface.
SDK=/home/skylar/PS5LM/.deps/native-ci-src/PS5_PayloadSDK

echo "=== [1] Apr-related declarations in SDK HEADERS ==="
grep -rniE "apr" "$SDK" --include="*.h" 2>/dev/null \
  | grep -iE "resolve|filesize|getfile|aprctrl|_apr_|commandbuf|submit|aprwait|aprinit" \
  | head -80

echo ""
echo "=== [2] Every distinct sceKernelApr* / sceApr* symbol referenced anywhere in SDK ==="
grep -rhoE "sce(Kernel)?Apr[A-Za-z0-9_]*" "$SDK" 2>/dev/null | sort -u

echo ""
echo "=== [3] Resolve-related symbols in the stubs (definitions/labels) ==="
grep -rnE "Resolve|GetFileSize|AprCtrl" "$SDK/sce_stubs/" 2>/dev/null | head -60

echo ""
echo "=== [4] Which SDK header(s) declare the resolve API the engine uses ==="
grep -rln "sceKernelAprResolveFilepathsToIds" "$SDK" 2>/dev/null | head
