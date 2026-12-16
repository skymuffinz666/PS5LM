#!/usr/bin/env bash
# Relink existing objects with private copies of the title-specific translation units.
# No edits to the WSL checkout, its build outputs, or the production title.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "${1:?output directory}")
backup=$(realpath "${2:?G1 backup directory}")
root=${PS5LM_ROOT:-$HOME/PS5LM}
export PS5_VULKAN_ROOT=${PS5_VULKAN_ROOT:-$root/.deps/native-ci-src/PS5_Vulkan}
vk=$PS5_VULKAN_ROOT
export PS5_PAYLOAD_SDK="$vk/.deps/native/ps5-payload-sdk"
sdk=$PS5_PAYLOAD_SDK
export PATH=/usr/lib/llvm-19/bin:$PATH LLVM_CONFIG=/usr/bin/llvm-config-19
tool=$vk/build/host/ps5-native-tool
build=$root/build/app-ps5
title=$build/title/PPSA99575
id=${3:-PPSA99580}
case "$id" in
    PPSA99580) name="PS5LM APR Test" ;;
    PPSA99581) name="PS5LM APR Uncensored" ;;
    PPSA99582) name="PS5LM APR Uncensored IQ3" ;;
    PPSA99583) name="PS5LM APR Uncensored IQ4" ;;
    PPSA99584) name="PS5LM APR Uncensored IQ4NL" ;;
    PPSA99585) name="PS5LM APR Uncensored IQ1S" ;;
    PPSA99586) name="PS5LM APR Uncensored IQ1M" ;;
    PPSA99587) name="PS5LM APR Uncensored IQ2 MTP2" ;;
    PPSA99588) name="PS5LM APR Uncensored IQ2 MTP1" ;;
    PPSA99589) name="PS5LM APR Uncensored IQ2 DFLASH2" ;;
    PPSA99590) name="PS5LM APR Uncensored IQ2 DFLASH2 R2" ;;
    PPSA99591) name="PS5LM APR Uncensored IQ2 MTP1 R2" ;;
    PPSA99592) name="PS5LM APR Uncensored IQ2 MTP2 R2" ;;
    PPSA99593) name="PS5LM APR Uncensored IQ2 MTP2 A1" ;;
    PPSA99594) name="PS5LM APR Uncensored IQ2 MTP2 0110" ;;
    PPSA99595) name="PS5LM APR Uncensored IQ2 MTP2 A2" ;;
    PPSA99596) name="PS5LM APR Uncensored IQ2 MTP2 A2" ;;
    PPSA99597) name="PS5LM APR Uncensored IQ2 MTP2 A345" ;;
    PPSA99598) name="PS5LM APR Uncensored IQ2 MTP2 A345 OV" ;;
    PPSA99599) name="PS5LM APR Thin" ;;
    PPSA99601) name="PS5LM APR Uncensored IQ2 MTP2 A345 DRIFT" ;;
    PPSA99602) name="PS5LM APR Uncensored IQ2 MTP2 A345 D2" ;;
    *) echo "Unexpected APR model title: $id" >&2; exit 1 ;;
esac
run=$(openssl rand -hex 8)
test ! -e "$out/run.txt"
mkdir -p "$out/src"/{sce_sys,sce_module}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -r "$title/assets" "$out/src/"
cp "$title/sce_sys/icon0.png" "$out/src/sce_sys/"
cp "$title/sce_module/libc.prx" "$out/src/sce_module/"
python3 - "$root" "$work" "$out/src" "$backup" "$run" "$id" "$name" <<'PY'
import json, pathlib, shlex, subprocess, sys
root, work, src, backup = map(pathlib.Path, sys.argv[1:5])
run = sys.argv[5]
tid, tname = sys.argv[6], sys.argv[7]
def one(text, a, b):
    if text.count(a) != 1:
        raise ValueError("Unexpected source for " + a)
    return text.replace(a, b)
meta = json.loads((root / "ps5/app/sce_sys/param.json").read_text())
meta.update(titleId=tid, conceptId=tid.removeprefix("PPSA"),
            contentId=f"UP9000-{tid}_00-PS5LMAPRMODEL001",
            contentVersion="01.000.000", downloadDataSize=256)
meta["localizedParameters"]["en-US"]["titleName"] = tname
(src / "sce_sys/param.json").write_text(json.dumps(meta, indent=2) + "\n")
args = (backup / "app-args.txt").read_text()
# Thin titles keep the shared /data model path; full titles stream from /app0.
if tid != "PPSA99599":
    args = one(args, "-m\n/data/PS5LM/models/", "-m\n/app0/models/")
(src / "apr-args.txt").write_text(args)
main = (root / "ps5/app/main.cpp").read_text()
main = one(main, 'args(root + "/app-args.txt")', 'args("/app0/apr-args.txt")')
for name in ("app.log", "llama.log", "quit", "model.txt", "text-only"):
    main = one(main, f'root + "/{name}"', f'root + "/apr-{name}"')
main = one(main, 'for (const auto & line : read_lines(g_files.env)) {',
    '''for (const auto & env_file : { g_files.env, data_path("apr-tune.txt") })
    for (const auto & line : read_lines(env_file)) {''')
(work / "main.cpp").write_text(main)
model = (root / "third_party/llama.cpp/src/llama-model.cpp").read_text()
# Keep only the passive init report, removing v8's scratch-file and empty-submit tests.
i = model.index("        // probe v6: characterize")
j = model.index("        if (n_resolved == 0)", i)
model = model[:i] + model[j:]
model = one(model, 'std::getenv("LLAMA_APR_PROBE")', '"1"')
report = f'"/data/PS5LM/apr-{run}-engine.txt"'
model = one(model, '"/data/PS5LM/apr-probe.txt"', report)
anchor = "void finish_wave_copy_locked(size_t wi, int bank, int rc, const llama_files & files) {"
model = one(model, anchor, anchor + '''
        static bool completed = false, failed = false;
        if ((rc == 0 && !completed) || (rc != 0 && !failed)) {
            if (FILE * f = fopen(''' + report + ''', "a")) {
                fprintf(f, "wave rc=%d wait_us=%llu\\n", rc, (unsigned long long) apr_sync_us);
                fclose(f);
            }
            (rc == 0 ? completed : failed) = true;
        }''')
(work / "llama-model.cpp").write_text(model)
build = root / "build/app-ps5/llama"
def compile_private(target):
    cmd = subprocess.check_output(["ninja", "-C", build, "-t", "commands", target],
                                  text=True).splitlines()[-1]
    flags = shlex.split(cmd)
    obj = pathlib.Path(target).name
    subprocess.run(flags[:flags.index("-MD")] + ["-c", work / obj.removesuffix(".o"), "-o", work / obj],
                   cwd=build, check=True)

compile_private("src/CMakeFiles/llama.dir/llama-model.cpp.o")
if "--spec-type\ndraft-dflash2\n" in args:
    # The target streams routed experts from /app0. The external dense draft
    # has none; resetting only its cache size still fails the loader's check.
    spec = (root / "third_party/llama.cpp/common/speculative.cpp").read_text()
    anchor = "    if (has_block_draft) {\n        // per-seq output positions:"
    spec = one(spec, anchor, r'''    if (has_block_draft) {
        result.moe_stream = false;
        LOG_INF("%s: dense block draft: moe_stream=0 (target=%d)\n", __func__, (int) params.moe_stream);
        // per-seq output positions:''')
    (work / "speculative.cpp").write_text(spec)
    compile_private("common/CMakeFiles/llama-common.dir/speculative.cpp.o")
if tid in ("PPSA99591", "PPSA99592", "PPSA99593", "PPSA99594", "PPSA99595", "PPSA99596", "PPSA99597", "PPSA99598", "PPSA99599", "PPSA99601", "PPSA99602"):
    # The prompt batch is already populated here. An optional snapshot
    # must not release the slot before slot_batched is assigned.
    server = (root / "third_party/llama.cpp/tools/server/server-context.cpp").read_text()
    if tid in ("PPSA99597", "PPSA99598", "PPSA99599", "PPSA99601", "PPSA99602"):
        # Replay adds rs_pend and pending input rows to GGSQ v4. A2 uses the
        # same model, KV types and cache directory but cannot read that layout.
        server = one(server, '        mix("SYSK1", 5);', '''        mix("SYSK1", 5);
        mix("GDN1", 4);
        mix_u64(LLAMA_STATE_SEQ_VERSION);
        mix_u64(llama_n_rs_seq(ctx_tgt));
        mix_u64(ctx_dft ? llama_n_rs_seq(ctx_dft) : 0);''')

        # state_clear has already removed the sequence. The compact QSA
        # indexer owns metadata only, so there are no tensor rows to zero.
        kv = (root / "third_party/llama.cpp/src/llama-kv-cache.cpp").read_text()
        kv = one(kv, 'if (sinfo.empty() || sinfo.size() == 0) {',
                     'if (ctxs_bufs.no_alloc || sinfo.empty() || sinfo.size() == 0) {')
        (work / "llama-kv-cache.cpp").write_text(kv)
        compile_private("src/CMakeFiles/llama.dir/llama-kv-cache.cpp.o")
    if tid == "PPSA99598":
        # build_moe_ffn computes allow_overlap but passed the bias flag into
        # that field, leaving biases defaulted and the 2-phase APR path off.
        graph = (root / "third_party/llama.cpp/src/llama-graph.cpp").read_text()
        graph = one(graph,
            "weight_before_ffn, up_exps_b || gate_exps_b || gate_up_exps_b }, selected_experts);",
            "weight_before_ffn, allow_overlap, up_exps_b || gate_exps_b || gate_up_exps_b }, selected_experts);")
        (work / "llama-graph.cpp").write_text(graph)
        compile_private("src/CMakeFiles/llama.dir/llama-graph.cpp.o")
    call = "create_checkpoint(slot, n_tokens_cur, pos_min, pos_max, sys_ckpt, sys_ckpt);"
    server = one(server, call, r'''try {
                            create_checkpoint(slot, n_tokens_cur, pos_min, pos_max, sys_ckpt, sys_ckpt);
                        } catch (const std::bad_alloc &) {
                            if (sys_ckpt) throw;
                            SLT_WRN(slot, "skipping optional prompt checkpoint at %d: allocation failed\n", (int) n_tokens_start);
                        }''')
    (work / "server-context.cpp").write_text(server)
    compile_private("tools/server/CMakeFiles/server-context.dir/server-context.cpp.o")
PY
cp "$build/llama/src/libllama.a" "$work/"
"$sdk/bin/llvm-ar" rcs "$work/libllama.a" "$work/llama-model.cpp.o"
if [[ -f "$work/llama-kv-cache.cpp.o" ]]; then
    "$sdk/bin/llvm-ar" rcs "$work/libllama.a" "$work/llama-kv-cache.cpp.o"
fi
if [[ -f "$work/llama-graph.cpp.o" ]]; then
    "$sdk/bin/llvm-ar" rcs "$work/libllama.a" "$work/llama-graph.cpp.o"
fi
gl=$root/third_party/ps5-homebrew-ui
"$root/ps5/app/ps5cxx" -std=c++20 -O2 -ffunction-sections -fdata-sections \
    -I "$build/sdk-heap/include" -DPS5LM_PATCHED_HEAP=1 -fexceptions -fcxx-exceptions -frtti \
    -I "$root/.deps/ps5-vk-headers/include" -I "$root/third_party/llama.cpp/ggml/include" \
    -I "$gl/src" -I "$gl/.deps/ps5-opengl/ps5-opengl-sdk-1.0.0/sdk/include" \
    -I "$root/ps5/app" -DGL_GLEXT_PROTOTYPES=1 -c "$work/main.cpp" -o "$work/main.o"
source "$vk/tools/radv-link.sh"
PS5_CLANG="$root/.deps/clang-shim/clang" radv_link_recipe "$vk" "$sdk" "$vk/.deps/native/radv-release/lib/libvulkan_radeon.ps5.a"
flags=()
for f in "${radv_link_flags[@]}"; do
    case $f in --defsym=getaddrinfo=*|--defsym=freeaddrinfo=*) ;; *) flags+=("$f") ;; esac
done
for f in sceAgcInit printf fprintf vprintf vfprintf puts fputs fputc putc putchar fwrite abort; do flags+=("--wrap=$f"); done
mapfile -t libs < <(find "$build/llama" -name '*.a' ! -name libllama.a | sort)
if [[ -f "$work/server-context.cpp.o" ]]; then
    server="$build/llama/tools/server/libserver-context.a"
    cp "$server" "$work/libserver-context.a"
    "$sdk/bin/llvm-ar" rcs "$work/libserver-context.a" "$work/server-context.cpp.o"
    libs=("${libs[@]/#"$server"/"$work/libserver-context.a"}")
fi
if [[ -f "$work/speculative.cpp.o" ]]; then
    common="$build/llama/common/libllama-common.a"
    cp "$common" "$work/libllama-common.a"
    "$sdk/bin/llvm-ar" rcs "$work/libllama-common.a" "$work/speculative.cpp.o"
    libs=("${libs[@]/#"$common"/"$work/libllama-common.a"}")
fi
obj=$build/obj
stubs=$build/stubs
"$sdk/bin/prospero-lld" "${radv_linker_script[@]}" --eh-frame-hdr "${flags[@]}" \
    --version-script "$vk/tooling/native/app-symbols.map" --exclude-libs=ALL -e _start -o "$work/pie.elf" \
    "$obj/app_crt.o" "$obj/app_cpp_runtime.o" "$work/main.o" \
    "$obj"/{display,model_plan,fleet_worker,settings,report,storage,log_sink,probes,fetch,market,ftp_writer,rpc_cache_writer,rpc_park_writer,prompt_cache_writer,heap_info,activity,sha256,dashboard,stats,usb_input}.o \
    --start-group "${libs[@]}" "$work/libllama.a" "$obj/libps5lm_kit.a" "$obj/libps5app_compat.a" \
    "$build/sdk-heap/libps5lm_heap.a" "$build/gl/libps5lm_gl.a" --end-group \
    "$stubs"/libSce{Agc,AgcDriver,Ampr,Mouse}.so "${radv_link_inputs[@]}" --as-needed "$sdk"/target/lib/*.so
"$tool" link --in "$work/pie.elf" --out "$work/eboot.elf" --stub-dir "$sdk/target/lib" \
    --stub "$stubs/libSceAgc.so" --stub "$stubs/libSceAgcDriver.so" --stub "$stubs/libSceAmpr.so" \
    --stub "$stubs/libSceMouse.so" --module-sdk 0x02000009 --companion-sdk 0x08050001 --file-name eboot.elf
"$tool" self --sign --in "$work/eboot.elf" --out "$out/src/eboot.bin" --magic 0xEEF51454
"$tool" self --inspect --file "$out/src/eboot.bin" >/dev/null
"$sdk/bin/prospero-clang" -Wall -Werror -O2 -DTITLE_ID="\"$id\"" -DRUN_ID="\"$run\"" \
    -o "$out/status.elf" "$here/launch-status.c" -lSceSystemService -lSceUserService
printf '%s\n' "$run" > "$out/run.txt"
