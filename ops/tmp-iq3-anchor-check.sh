#!/usr/bin/env bash
# Anchor check for the PPSA99582 model-build (model-build.sh one() requires exact counts).
set -u
cd /home/skylar/PS5LM || exit 1
echo "== llama-model.cpp anchors (need exact 1 unless noted) =="
for p in "probe v6: characterize" 'std::getenv("LLAMA_APR_PROBE")' '"/data/PS5LM/apr-probe.txt"' "void finish_wave_copy_locked(size_t wi, int bank, int rc, const llama_files & files) {" "        if (n_resolved == 0)"; do
  printf '%s -> %s\n' "$p" "$(grep -cF "$p" third_party/llama.cpp/src/llama-model.cpp)"
done
echo "== main.cpp anchors (each need exact 1) =="
for p in 'args(root + "/app-args.txt")' 'for (const auto & line : read_lines(g_files.env)) {' 'root + "/app.log"' 'root + "/llama.log"' 'root + "/quit"' 'root + "/model.txt"' 'root + "/text-only"'; do
  printf '%s -> %s\n' "$p" "$(grep -cF "$p" ps5/app/main.cpp)"
done
echo "== required files =="
ls -la ps5/app/sce_sys/param.json ps5/app/main.cpp third_party/llama.cpp/src/llama-model.cpp build/app-ps5/llama/src/libllama.a 2>&1
echo "== git state =="
git log --oneline -1
git status --porcelain | head -5
echo ANCHOR_CHECK_DONE
