#!/usr/bin/env bash
# Run in WSL: bash ops/apr-ppr/build.sh <new-output-dir>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "${1:?new output directory}")
root=${PS5LM_ROOT:-$HOME/PS5LM}
export PS5_VULKAN_ROOT=${PS5_VULKAN_ROOT:-$root/.deps/native-ci-src/PS5_Vulkan}
vk=$PS5_VULKAN_ROOT
export PS5_PAYLOAD_SDK="$vk/.deps/native/ps5-payload-sdk"
sdk=$PS5_PAYLOAD_SDK
export PATH=/usr/lib/llvm-19/bin:$PATH LLVM_CONFIG=/usr/bin/llvm-config-19
tool=$vk/build/host/ps5-native-tool
ampr=$root/build/app-ps5/stubs/libSceAmpr.so
test -f "$ampr" || { echo "Build the PS5LM native app first for its AMPR link stub" >&2; exit 1; }
id=PPSA99579
run=$(openssl rand -hex 8)
mkdir "$out"
mkdir -p "$out/src"/{sce_sys,sce_module,models}
printf '%s\n' "$run" > "$out/run.txt"

# Same native startup, runtime and module versions as scripts/build-app.sh.
"$root/ps5/app/ps5cc" -O2 -Wall -Wextra -Werror -DRUN_ID="\"$run\"" -c "$here/probe.c" -o "$out/probe.o"
"$root/ps5/app/ps5cc" -O2 -Wall -Wextra -Werror -c "$here/dma.c" -o "$out/dma.o"
"$root/ps5/app/ps5cxx" -O2 -std=c++20 -fno-exceptions -fno-rtti \
    -c "$vk/tooling/native/app_crt.cpp" -o "$out/crt.o"
"$sdk/bin/prospero-lld" -T "$vk/tooling/native/ps5-pie.ld" --exclude-libs=ALL -e _start \
    -o "$out/pie.elf" "$out/crt.o" "$out/probe.o" "$out/dma.o" "$sdk/target/lib/libps5platform.a" "$ampr" \
    --as-needed "$sdk"/target/lib/*.so
"$tool" link --in "$out/pie.elf" --out "$out/eboot.elf" --stub-dir "$sdk/target/lib" \
    --stub "$ampr" --module-sdk 0x02000009 --companion-sdk 0x08050001 --file-name eboot.elf
"$tool" self --sign --in "$out/eboot.elf" --out "$out/src/eboot.bin" --magic 0xEEF51454
cp "$vk/runtime/libc.prx" "$out/src/sce_module/"
for file in "$out/src/eboot.bin" "$out/src/sce_module/libc.prx"; do
    "$tool" self --inspect --file "$file" > /dev/null
done
"$sdk/bin/prospero-clang" -Wall -Werror -O2 -DTITLE_ID="\"$id\"" \
    -o "$out/launch-$id.elf" "$root/ps5/app/launch_app.c" -lSceSystemService -lSceUserService
cp "$root/ps5/app/sce_sys/icon0.png" "$out/src/sce_sys/"
python3 - "$root/ps5/app/sce_sys/param.json" "$out/src" "$id" "$run" <<'PY'
import json, pathlib, random, sys
param, src, title, run = sys.argv[1:]
src = pathlib.Path(src)
meta = json.loads(pathlib.Path(param).read_text())
meta.update(titleId=title, conceptId=title[4:], contentId=f"UP9000-{title}_00-PS5LMAPRPROBE001",
            contentVersion="01.000.003", downloadDataSize=256)
meta["localizedParameters"]["en-US"]["titleName"] = "PS5LM APR Probe"
(src / "sce_sys/param.json").write_text(json.dumps(meta, indent=2) + "\n")
for name, tag, size in [("models/apr.bin", "model", 1048576), ("apr_v8_probe.bin", "small", 4096),
                        ("models/dma.bin", "dma", 16 * 1024 * 1024)]:
    marker = f"{run}:{tag}".encode()
    (src / name).write_bytes(marker + random.Random(run + tag).randbytes(size - len(marker)))
print("staged", title, run, src)
PY
bash "$here/build-status.sh" "$out"
